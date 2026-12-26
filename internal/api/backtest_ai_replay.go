package api

import (
	"math"
	"sort"
	"strings"
	"time"

	"strand/internal/market"
	"strand/internal/store"
)

type aiReplayEvent struct {
	Time    int64
	Cycle   int
	Actions []store.DecisionAction
}

// runAIDecisionReplay walks the same shared-account envelope as the rule
// backtest, but entries and discretionary exits come from stored Autopilot
// decisions instead of EMA/RSI stand-in signals.
func runAIDecisionReplay(series []replaySeries, p replayParams, events []aiReplayEvent, exchange string) replayResult {
	bySym := make(map[string][]market.Candle, len(series))
	idx := make(map[string]map[int64]int, len(series))
	atr := make(map[string][]float64, len(series))
	timeSet := map[int64]struct{}{}
	for _, s := range series {
		bySym[s.Symbol] = s.Bars
		m := make(map[int64]int, len(s.Bars))
		for i, b := range s.Bars {
			m[b.OpenTime] = i
			timeSet[b.OpenTime] = struct{}{}
		}
		idx[s.Symbol] = m
		atr[s.Symbol] = atrSeries(s.Bars, p.ATRPeriod)
	}
	timeline := make([]int64, 0, len(timeSet))
	for t := range timeSet {
		timeline = append(timeline, t)
	}
	sort.Slice(timeline, func(i, j int) bool { return timeline[i] < timeline[j] })

	res := replayResult{Benchmark: map[string]float64{}}
	for _, s := range series {
		if len(s.Bars) > 1 && s.Bars[0].Close > 0 {
			res.Benchmark[s.Symbol] = round2((s.Bars[len(s.Bars)-1].Close - s.Bars[0].Close) / s.Bars[0].Close * 100)
		}
	}

	eventsByBar := map[int64][]aiReplayEvent{}
	for _, ev := range events {
		bar := barForDecision(timeline, ev.Time)
		if bar == 0 {
			continue
		}
		eventsByBar[bar] = append(eventsByBar[bar], ev)
	}

	cash := p.Initial
	open := map[string]*replayPos{}
	lastClose := map[string]float64{}
	lastIdx := map[string]int{}
	peak := p.Initial
	dayStart := p.Initial
	dayKey := int64(-1)
	pausedDay := int64(-1)
	halted := false
	exposedBars := 0

	equity := func() float64 {
		eq := cash
		for sym, pos := range open {
			px := lastClose[sym]
			eq += pos.margin + pos.side*(px-pos.entry)*pos.qty
		}
		return eq
	}
	closePos := func(pos *replayPos, px float64, t int64, i int, reason string) {
		fill := px * (1 - pos.side*p.SlipRate)
		fee := math.Abs(fill*pos.qty) * p.FeeRate
		pnl := pos.side*(fill-pos.entry)*pos.qty - fee - pos.fees
		cash += pos.margin + pos.side*(fill-pos.entry)*pos.qty - fee
		res.FeesTotal += fee
		side := "long"
		if pos.side < 0 {
			side = "short"
		}
		pct := 0.0
		if pos.margin > 0 {
			pct = pnl / pos.margin * 100
		}
		res.Trades = append(res.Trades, replayTrade{
			Symbol: pos.sym, Side: side, EntryTime: pos.openTime, ExitTime: t,
			EntryPrice: roundSig(pos.entry), ExitPrice: roundSig(fill),
			StopLoss: roundSig(pos.stop), TakeProfit: roundSig(pos.take),
			Quantity: roundSig(pos.qty), Notional: round2(pos.entry * pos.qty),
			Leverage: pos.lev, PnL: round2(pnl), PnLPct: round2(pct),
			Fees: round2(fee + pos.fees), Reason: reason, BarsHeld: i - pos.openIdx,
		})
		delete(open, pos.sym)
	}
	flattenAll := func(t int64, reason string) {
		syms := make([]string, 0, len(open))
		for sym := range open {
			syms = append(syms, sym)
		}
		sort.Strings(syms)
		for _, sym := range syms {
			pos := open[sym]
			closePos(pos, lastClose[sym], t, lastIdx[sym], reason)
		}
	}

	for _, t := range timeline {
		for _, sym := range sortedKeys(open) {
			pos := open[sym]
			i, ok := idx[pos.sym][t]
			if !ok {
				continue
			}
			b := bySym[pos.sym][i]
			lastClose[pos.sym] = b.Close
			hitStop := (pos.side > 0 && b.Low <= pos.stop) || (pos.side < 0 && b.High >= pos.stop)
			hitTake := (pos.side > 0 && b.High >= pos.take) || (pos.side < 0 && b.Low <= pos.take)
			switch {
			case hitStop:
				closePos(pos, pos.stop, t, i, "stop_loss")
			case hitTake:
				closePos(pos, pos.take, t, i, "take_profit")
			}
		}
		for _, s := range series {
			if i, ok := idx[s.Symbol][t]; ok {
				lastClose[s.Symbol] = bySym[s.Symbol][i].Close
				lastIdx[s.Symbol] = i
			}
		}

		eq := equity()
		day := t / 86400000
		if day != dayKey {
			dayKey = day
			dayStart = eq
		}
		if eq > peak {
			peak = eq
		}
		if !halted && p.MaxDrawdownPct > 0 && peak > 0 {
			if dd := (peak - eq) / peak * 100; dd >= p.MaxDrawdownPct {
				flattenAll(t, "hard_gate_drawdown")
				halted = true
				eq = equity()
				res.GateEvents = append(res.GateEvents, replayGateEvent{Time: t, Gate: "max_drawdown", Equity: round2(eq), Pct: round2(dd), Action: "flatten_and_stop"})
			}
		}
		if !halted && pausedDay != day && p.DailyLossPct > 0 && dayStart > 0 {
			if loss := (dayStart - eq) / dayStart * 100; loss >= p.DailyLossPct {
				flattenAll(t, "hard_gate_daily_loss")
				pausedDay = day
				eq = equity()
				res.GateEvents = append(res.GateEvents, replayGateEvent{Time: t, Gate: "daily_loss", Equity: round2(eq), Pct: round2(loss), Action: "flatten_and_pause_until_next_day"})
			}
		}

		if !halted && pausedDay != day {
			for _, ev := range eventsByBar[t] {
				applyAIActions(&cash, open, lastClose, lastIdx, idx, bySym, atr, p, exchange, t, ev, closePos, equity, &res)
			}
		}

		if len(open) > 0 {
			exposedBars++
		}
		res.Curve = append(res.Curve, backtestPoint{Time: t, Equity: round2(equity())})
	}

	if len(timeline) > 0 {
		flattenAll(timeline[len(timeline)-1], "end_of_window")
		if n := len(res.Curve); n > 0 {
			res.Curve[n-1].Equity = round2(cash)
		}
	}
	res.FinalEq = round2(cash)
	res.Halted = halted
	runPeak := p.Initial
	for _, pt := range res.Curve {
		if pt.Equity > runPeak {
			runPeak = pt.Equity
		}
		if runPeak > 0 {
			if dd := (runPeak - pt.Equity) / runPeak * 100; dd > res.MaxDDPct {
				res.MaxDDPct = dd
			}
		}
	}
	res.MaxDDPct = round2(res.MaxDDPct)
	if len(timeline) > 0 {
		res.ExposurePct = round2(float64(exposedBars) / float64(len(timeline)) * 100)
	}
	markTradeSignals(res.Curve, res.Trades)
	return res
}

func applyAIActions(
	cash *float64,
	open map[string]*replayPos,
	lastClose map[string]float64,
	lastIdx map[string]int,
	idx map[string]map[int64]int,
	bySym map[string][]market.Candle,
	atr map[string][]float64,
	p replayParams,
	exchange string,
	t int64,
	ev aiReplayEvent,
	closePos func(*replayPos, float64, int64, int, string),
	equity func() float64,
	res *replayResult,
) {
	for _, act := range ev.Actions {
		if !act.Success && strings.TrimSpace(act.Error) != "" {
			continue
		}
		action := strings.ToLower(strings.TrimSpace(act.Action))
		sym := matchReplaySymbol(exchange, act.Symbol, bySym)
		if action == "wait" || action == "hold" || action == "" {
			continue
		}
		if sym == "" {
			continue
		}
		switch action {
		case "close_long", "close_short":
			pos := open[sym]
			if pos == nil {
				continue
			}
			want := 1.0
			if action == "close_short" {
				want = -1
			}
			if pos.side != want {
				continue
			}
			closePos(pos, lastClose[sym], t, lastIdx[sym], "signal_exit")
		case "open_long", "open_short":
			if _, held := open[sym]; held || len(open) >= p.MaxPositions {
				continue
			}
			i, ok := idx[sym][t]
			if !ok {
				continue
			}
			b := bySym[sym][i]
			if b.Close <= 0 {
				continue
			}
			side := 1.0
			if action == "open_short" {
				side = -1
			}
			lev, ratio := p.AltLeverage, p.AltRatio
			if isMajorBacktestSymbol(sym) {
				lev, ratio = p.MajorLeverage, p.MajorRatio
			}
			if act.Leverage > 0 {
				lev = act.Leverage
			}
			eqNow := equity()
			notional := eqNow * ratio
			if act.Quantity > 0 {
				notional = act.Quantity * b.Close
			}
			usedMargin := 0.0
			for _, op := range open {
				usedMargin += op.margin
			}
			room := eqNow*p.MaxMarginUsage - usedMargin
			if notional/float64(lev) > room {
				notional = room * float64(lev)
			}
			if notional < p.MinPosition || notional <= 0 {
				continue
			}
			entry := b.Close * (1 + side*p.SlipRate)
			atrNow := 0.0
			if i < len(atr[sym]) {
				atrNow = atr[sym][i]
			}
			stopDist := atrNow * p.ATRStopMult
			if stopDist <= 0 {
				stopDist = entry * 0.02
			}
			if maxDist := entry * 0.8 / float64(lev); stopDist > maxDist {
				stopDist = maxDist
			}
			stop := entry - side*stopDist
			take := entry + side*stopDist*p.RewardRisk
			if act.StopLoss > 0 {
				stop = act.StopLoss
			}
			if act.TakeProfit > 0 {
				take = act.TakeProfit
			}
			margin := notional / float64(lev)
			fee := notional * p.FeeRate
			if margin+fee > *cash {
				continue
			}
			*cash -= margin + fee
			res.FeesTotal += fee
			open[sym] = &replayPos{
				sym: sym, side: side, qty: notional / entry, entry: entry,
				stop: stop, take: take, margin: margin, lev: lev,
				openTime: t, openIdx: i, fees: fee,
			}
		}
	}
}

func matchReplaySymbol(exchange, raw string, bySym map[string][]market.Candle) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if _, ok := bySym[raw]; ok {
		return raw
	}
	mapped := backtestSymbolFor(exchange, raw)
	if _, ok := bySym[mapped]; ok {
		return mapped
	}
	upper := strings.ToUpper(raw)
	for sym := range bySym {
		if strings.EqualFold(sym, raw) || strings.EqualFold(sym, mapped) || strings.EqualFold(sym, upper) {
			return sym
		}
		if strings.HasPrefix(strings.ToUpper(raw), strings.ToUpper(sym)) {
			return sym
		}
	}
	return ""
}

func barForDecision(timeline []int64, ts int64) int64 {
	if len(timeline) == 0 || ts <= 0 {
		return 0
	}
	i := sort.Search(len(timeline), func(i int) bool { return timeline[i] > ts })
	if i == 0 {
		return 0
	}
	return timeline[i-1]
}

func decisionsToEvents(records []*store.DecisionRecord) []aiReplayEvent {
	out := make([]aiReplayEvent, 0, len(records))
	for _, rec := range records {
		if rec == nil || !rec.Success {
			continue
		}
		ts := rec.Timestamp
		if ts.IsZero() {
			continue
		}
		out = append(out, aiReplayEvent{
			Time:    ts.UTC().UnixMilli(),
			Cycle:   rec.CycleNumber,
			Actions: rec.Decisions,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Time < out[j].Time })
	return out
}

func replayWindowTimes(series []replaySeries) (time.Time, time.Time) {
	var start, end time.Time
	for _, s := range series {
		if len(s.Bars) == 0 {
			continue
		}
		first := time.UnixMilli(s.Bars[0].OpenTime).UTC()
		lastBar := s.Bars[len(s.Bars)-1]
		last := time.UnixMilli(lastBar.CloseTime).UTC()
		if last.IsZero() {
			last = time.UnixMilli(lastBar.OpenTime).UTC()
		}
		if start.IsZero() || first.Before(start) {
			start = first
		}
		if end.IsZero() || last.After(end) {
			end = last
		}
	}
	return start, end
}
