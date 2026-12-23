package api

import (
	"math"
	"sort"
	"strings"
	"time"

	"strand/internal/market"
	"strand/internal/store"
)

// replayParams is the execution envelope the replay mirrors from a strategy.
type replayParams struct {
	Initial        float64
	FeeRate        float64 // per side, e.g. 0.0005
	SlipRate       float64 // per fill, adverse
	EMAFast        int
	EMASlow        int
	RSIPeriod      int // 0 disables the RSI filter
	ATRPeriod      int
	ATRStopMult    float64
	RewardRisk     float64
	MaxPositions   int
	MaxMarginUsage float64
	MinPosition    float64
	MajorLeverage  int
	AltLeverage    int
	MajorRatio     float64
	AltRatio       float64
	DailyLossPct   float64
	MaxDrawdownPct float64
}

func replayParamsFromStrategy(cfg store.StrategyConfig, initial, feeBps, slipBps float64) replayParams {
	fast, slow := backtestEMAPeriods(cfg.Indicators)
	rc := cfg.RiskControl
	p := replayParams{
		Initial:        initial,
		FeeRate:        feeBps / 10000,
		SlipRate:       slipBps / 10000,
		EMAFast:        fast,
		EMASlow:        slow,
		ATRPeriod:      14,
		ATRStopMult:    1.5,
		RewardRisk:     rc.MinRiskRewardRatio,
		MaxPositions:   rc.MaxPositions,
		MaxMarginUsage: rc.MaxMarginUsage,
		MinPosition:    rc.MinPositionSize,
		MajorLeverage:  rc.BTCETHMaxLeverage,
		AltLeverage:    rc.AltcoinMaxLeverage,
		MajorRatio:     rc.BTCETHMaxPositionValueRatio,
		AltRatio:       rc.AltcoinMaxPositionValueRatio,
		DailyLossPct:   rc.DailyLossLimitPct,
		MaxDrawdownPct: rc.MaxDrawdownPct,
	}
	if cfg.Indicators.EnableRSI {
		p.RSIPeriod = 14
		if len(cfg.Indicators.RSIPeriods) > 0 && cfg.Indicators.RSIPeriods[len(cfg.Indicators.RSIPeriods)-1] > 1 {
			p.RSIPeriod = cfg.Indicators.RSIPeriods[len(cfg.Indicators.RSIPeriods)-1]
		}
	}
	if len(cfg.Indicators.ATRPeriods) > 0 && cfg.Indicators.ATRPeriods[0] > 1 {
		p.ATRPeriod = cfg.Indicators.ATRPeriods[0]
	}
	if p.RewardRisk < 1 {
		p.RewardRisk = 2
	}
	if p.MaxPositions < 1 {
		p.MaxPositions = 3
	}
	if p.MaxMarginUsage <= 0 || p.MaxMarginUsage > 1 {
		p.MaxMarginUsage = 0.9
	}
	if p.MajorLeverage < 1 {
		p.MajorLeverage = 5
	}
	if p.AltLeverage < 1 {
		p.AltLeverage = 3
	}
	if p.MajorRatio <= 0 {
		p.MajorRatio = 1
	}
	if p.AltRatio <= 0 {
		p.AltRatio = 0.5
	}
	return p
}

type replaySeries struct {
	Symbol string
	Bars   []market.Candle
}

type replayTrade struct {
	Symbol     string  `json:"symbol"`
	Side       string  `json:"side"`
	EntryTime  int64   `json:"entry_time"`
	ExitTime   int64   `json:"exit_time"`
	EntryPrice float64 `json:"entry_price"`
	ExitPrice  float64 `json:"exit_price"`
	StopLoss   float64 `json:"stop_loss"`
	TakeProfit float64 `json:"take_profit"`
	Quantity   float64 `json:"quantity"`
	Notional   float64 `json:"notional"`
	Leverage   int     `json:"leverage"`
	PnL        float64 `json:"pnl"`
	PnLPct     float64 `json:"pnl_pct"` // on margin
	Fees       float64 `json:"fees"`
	Reason     string  `json:"reason"`
	BarsHeld   int     `json:"bars_held"`
}

type replayGateEvent struct {
	Time   int64   `json:"time"`
	Gate   string  `json:"gate"`
	Equity float64 `json:"equity"`
	Pct    float64 `json:"pct"`
	Action string  `json:"action"`
}

type replayResult struct {
	Curve       []backtestPoint
	Trades      []replayTrade
	GateEvents  []replayGateEvent
	FinalEq     float64
	MaxDDPct    float64
	ExposurePct float64
	Halted      bool
	FeesTotal   float64
	Benchmark   map[string]float64
}

type replayPos struct {
	sym      string
	side     float64 // +1 long, -1 short
	qty      float64
	entry    float64
	stop     float64
	take     float64
	margin   float64
	lev      int
	openTime int64
	openIdx  int
	fees     float64
}

type replayInd struct {
	fast, slow, rsi, atr []float64
	idx                  map[int64]int
}

func emaSeries(closes []float64, period int) []float64 {
	out := make([]float64, len(closes))
	if period <= 0 || len(closes) < period {
		return out
	}
	k := 2.0 / float64(period+1)
	sum := 0.0
	for i := 0; i < period; i++ {
		sum += closes[i]
	}
	out[period-1] = sum / float64(period)
	for i := period; i < len(closes); i++ {
		out[i] = closes[i]*k + out[i-1]*(1-k)
	}
	return out
}

func rsiSeries(closes []float64, period int) []float64 {
	out := make([]float64, len(closes))
	if period <= 0 || len(closes) <= period {
		return out
	}
	gain, loss := 0.0, 0.0
	for i := 1; i <= period; i++ {
		d := closes[i] - closes[i-1]
		if d >= 0 {
			gain += d
		} else {
			loss -= d
		}
	}
	gain /= float64(period)
	loss /= float64(period)
	rsiOf := func(g, l float64) float64 {
		if l == 0 {
			return 100
		}
		return 100 - 100/(1+g/l)
	}
	out[period] = rsiOf(gain, loss)
	for i := period + 1; i < len(closes); i++ {
		d := closes[i] - closes[i-1]
		g, l := math.Max(d, 0), math.Max(-d, 0)
		gain = (gain*float64(period-1) + g) / float64(period)
		loss = (loss*float64(period-1) + l) / float64(period)
		out[i] = rsiOf(gain, loss)
	}
	return out
}

func atrSeries(bars []market.Candle, period int) []float64 {
	out := make([]float64, len(bars))
	if period <= 0 || len(bars) <= period {
		return out
	}
	tr := func(i int) float64 {
		prev := bars[i-1].Close
		return math.Max(bars[i].High-bars[i].Low, math.Max(math.Abs(bars[i].High-prev), math.Abs(bars[i].Low-prev)))
	}
	sum := 0.0
	for i := 1; i <= period; i++ {
		sum += tr(i)
	}
	out[period] = sum / float64(period)
	for i := period + 1; i < len(bars); i++ {
		out[i] = (out[i-1]*float64(period-1) + tr(i)) / float64(period)
	}
	return out
}

// runStrategyReplay steps every symbol bar by bar on one shared account:
// EMA-cross entries (RSI-filtered), ATR stops with the strategy's reward:risk
// target, leverage and sizing from RiskControl, margin cap with auto-reduce,
// max concurrent positions, fees + slippage, and both hard gates.
func runStrategyReplay(series []replaySeries, p replayParams) replayResult {
	ind := make(map[string]*replayInd, len(series))
	bySym := make(map[string][]market.Candle, len(series))
	timeSet := map[int64]struct{}{}
	for _, s := range series {
		closes := make([]float64, len(s.Bars))
		idx := make(map[int64]int, len(s.Bars))
		for i, b := range s.Bars {
			closes[i] = b.Close
			idx[b.OpenTime] = i
			timeSet[b.OpenTime] = struct{}{}
		}
		in := &replayInd{
			fast: emaSeries(closes, p.EMAFast),
			slow: emaSeries(closes, p.EMASlow),
			atr:  atrSeries(s.Bars, p.ATRPeriod),
			idx:  idx,
		}
		if p.RSIPeriod > 0 {
			in.rsi = rsiSeries(closes, p.RSIPeriod)
		}
		ind[s.Symbol] = in
		bySym[s.Symbol] = s.Bars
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
	warmup := p.EMASlow
	if p.ATRPeriod+1 > warmup {
		warmup = p.ATRPeriod + 1
	}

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
		// 1) Protective exits intrabar, then signal exits at the close.
		for _, sym := range sortedKeys(open) {
			pos := open[sym]
			i, ok := ind[sym].idx[t]
			if !ok {
				continue
			}
			b := bySym[sym][i]
			lastClose[sym] = b.Close
			hitStop := (pos.side > 0 && b.Low <= pos.stop) || (pos.side < 0 && b.High >= pos.stop)
			hitTake := (pos.side > 0 && b.High >= pos.take) || (pos.side < 0 && b.Low <= pos.take)
			switch {
			case hitStop: // stop first when both touch: the conservative read
				closePos(pos, pos.stop, t, i, "stop_loss")
			case hitTake:
				closePos(pos, pos.take, t, i, "take_profit")
			default:
				in := ind[sym]
				if i > 0 && in.fast[i] > 0 && in.slow[i] > 0 {
					flipDown := pos.side > 0 && in.fast[i] < in.slow[i]
					flipUp := pos.side < 0 && in.fast[i] > in.slow[i]
					if flipDown || flipUp {
						closePos(pos, b.Close, t, i, "signal_exit")
					}
				}
			}
		}
		for sym, in := range ind {
			if i, ok := in.idx[t]; ok {
				lastClose[sym] = bySym[sym][i].Close
				lastIdx[sym] = i
			}
		}

		// 2) Hard gates on marked equity (same semantics as Autopilot).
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

		// 3) Entries on fresh crosses while the book has room.
		if !halted && pausedDay != day {
			for _, s := range series {
				sym := s.Symbol
				if _, held := open[sym]; held || len(open) >= p.MaxPositions {
					continue
				}
				in := ind[sym]
				i, ok := in.idx[t]
				if !ok || i < warmup || i < 1 {
					continue
				}
				f0, s0, f1, s1 := in.fast[i-1], in.slow[i-1], in.fast[i], in.slow[i]
				if f0 <= 0 || s0 <= 0 {
					continue
				}
				side := 0.0
				if f0 <= s0 && f1 > s1 {
					side = 1
				} else if f0 >= s0 && f1 < s1 {
					side = -1
				}
				if side == 0 {
					continue
				}
				if in.rsi != nil {
					r := in.rsi[i]
					if (side > 0 && r >= 70) || (side < 0 && r <= 30) {
						continue
					}
				}
				atr := in.atr[i]
				b := bySym[sym][i]
				if atr <= 0 || b.Close <= 0 {
					continue
				}
				lev, ratio := p.AltLeverage, p.AltRatio
				if isMajorBacktestSymbol(sym) {
					lev, ratio = p.MajorLeverage, p.MajorRatio
				}
				eqNow := equity()
				notional := eqNow * ratio
				usedMargin := 0.0
				for _, op := range open {
					usedMargin += op.margin
				}
				room := eqNow*p.MaxMarginUsage - usedMargin
				if notional/float64(lev) > room {
					notional = room * float64(lev) // auto-reduce to the margin cap
				}
				if notional < p.MinPosition || notional <= 0 {
					continue
				}
				entry := b.Close * (1 + side*p.SlipRate)
				stopDist := atr * p.ATRStopMult
				if maxDist := entry * 0.8 / float64(lev); stopDist > maxDist {
					stopDist = maxDist // keep the stop inside liquidation
				}
				margin := notional / float64(lev)
				fee := notional * p.FeeRate
				if margin+fee > cash {
					continue
				}
				cash -= margin + fee
				res.FeesTotal += fee
				open[sym] = &replayPos{
					sym: sym, side: side, qty: notional / entry, entry: entry,
					stop: entry - side*stopDist, take: entry + side*stopDist*p.RewardRisk,
					margin: margin, lev: lev, openTime: t, openIdx: i, fees: fee,
				}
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

func sortedKeys(m map[string]*replayPos) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// markTradeSignals tags curve points with entry/exit labels for the chart.
func markTradeSignals(curve []backtestPoint, trades []replayTrade) {
	at := make(map[int64]int, len(curve))
	for i, pt := range curve {
		at[pt.Time] = i
	}
	tag := func(t int64, label string) {
		if i, ok := at[t]; ok {
			if curve[i].Signal == "" {
				curve[i].Signal = label
			} else if !strings.Contains(curve[i].Signal, label) {
				curve[i].Signal += "," + label
			}
		}
	}
	for _, tr := range trades {
		tag(tr.EntryTime, "enter_"+tr.Side)
		tag(tr.ExitTime, tr.Reason)
	}
}

type replaySymbolStat struct {
	Symbol       string  `json:"symbol"`
	Trades       int     `json:"trades"`
	Wins         int     `json:"wins"`
	PnL          float64 `json:"pnl"`
	WinRatePct   float64 `json:"win_rate_pct"`
	BenchmarkPct float64 `json:"benchmark_pct"`
}

type replayStats struct {
	Trades       int            `json:"trades"`
	Wins         int            `json:"wins"`
	WinRatePct   float64        `json:"win_rate_pct"`
	ProfitFactor float64        `json:"profit_factor"`
	AvgWin       float64        `json:"avg_win"`
	AvgLoss      float64        `json:"avg_loss"`
	Expectancy   float64        `json:"expectancy"`
	LongTrades   int            `json:"long_trades"`
	ShortTrades  int            `json:"short_trades"`
	LongPnL      float64        `json:"long_pnl"`
	ShortPnL     float64        `json:"short_pnl"`
	AvgBarsHeld  float64        `json:"avg_bars_held"`
	ExitReasons  map[string]int `json:"exit_reasons"`
}

func summarizeReplay(trades []replayTrade, bench map[string]float64) (replayStats, []replaySymbolStat) {
	st := replayStats{ExitReasons: map[string]int{}}
	grossWin, grossLoss := 0.0, 0.0
	bars := 0
	per := map[string]*replaySymbolStat{}
	for _, tr := range trades {
		st.Trades++
		bars += tr.BarsHeld
		st.ExitReasons[tr.Reason]++
		if tr.PnL > 0 {
			st.Wins++
			grossWin += tr.PnL
		} else {
			grossLoss -= tr.PnL
		}
		if tr.Side == "long" {
			st.LongTrades++
			st.LongPnL += tr.PnL
		} else {
			st.ShortTrades++
			st.ShortPnL += tr.PnL
		}
		ps := per[tr.Symbol]
		if ps == nil {
			ps = &replaySymbolStat{Symbol: tr.Symbol}
			per[tr.Symbol] = ps
		}
		ps.Trades++
		ps.PnL += tr.PnL
		if tr.PnL > 0 {
			ps.Wins++
		}
	}
	if st.Trades > 0 {
		st.WinRatePct = round2(float64(st.Wins) / float64(st.Trades) * 100)
		st.Expectancy = round2((grossWin - grossLoss) / float64(st.Trades))
		st.AvgBarsHeld = round2(float64(bars) / float64(st.Trades))
	}
	if st.Wins > 0 {
		st.AvgWin = round2(grossWin / float64(st.Wins))
	}
	if losses := st.Trades - st.Wins; losses > 0 {
		st.AvgLoss = round2(-grossLoss / float64(losses))
	}
	if grossLoss > 0 {
		st.ProfitFactor = round2(grossWin / grossLoss)
	} else if grossWin > 0 {
		st.ProfitFactor = 999
	}
	st.LongPnL = round2(st.LongPnL)
	st.ShortPnL = round2(st.ShortPnL)

	syms := make([]string, 0, len(bench))
	for sym := range bench {
		syms = append(syms, sym)
	}
	sort.Strings(syms)
	out := make([]replaySymbolStat, 0, len(syms))
	for _, sym := range syms {
		ps := per[sym]
		if ps == nil {
			ps = &replaySymbolStat{Symbol: sym}
		}
		ps.PnL = round2(ps.PnL)
		if ps.Trades > 0 {
			ps.WinRatePct = round2(float64(ps.Wins) / float64(ps.Trades) * 100)
		}
		ps.BenchmarkPct = bench[sym]
		out = append(out, *ps)
	}
	return st, out
}

// downsampleCurve keeps at most n points, always including signal points.
func downsampleCurve(curve []backtestPoint, n int) []backtestPoint {
	if len(curve) <= n || n < 2 {
		return curve
	}
	step := float64(len(curve)-1) / float64(n-1)
	keep := make(map[int]bool, n)
	for k := 0; k < n; k++ {
		keep[int(math.Round(float64(k)*step))] = true
	}
	out := make([]backtestPoint, 0, n+16)
	for i, pt := range curve {
		if keep[i] || pt.Signal != "" {
			out = append(out, pt)
		}
	}
	return out
}

func replayWindow(series []replaySeries) (time.Time, time.Time) {
	var lo, hi int64
	for _, s := range series {
		if len(s.Bars) == 0 {
			continue
		}
		if lo == 0 || s.Bars[0].OpenTime < lo {
			lo = s.Bars[0].OpenTime
		}
		if last := s.Bars[len(s.Bars)-1].OpenTime; last > hi {
			hi = last
		}
	}
	return time.UnixMilli(lo).UTC(), time.UnixMilli(hi).UTC()
}
