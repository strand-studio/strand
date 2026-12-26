package api

import (
	"math"
	"testing"

	"strand/internal/market"
	"strand/internal/store"
)

func synthBars(n int, start float64, step func(i int) float64) []market.Candle {
	out := make([]market.Candle, n)
	px := start
	for i := 0; i < n; i++ {
		open := px
		px = math.Max(0.01, px*(1+step(i)))
		hi := math.Max(open, px) * 1.002
		lo := math.Min(open, px) * 0.998
		out[i] = market.Candle{
			OpenTime: int64(i) * 3600_000, Open: open, High: hi, Low: lo,
			Close: px, Volume: 100, CloseTime: int64(i)*3600_000 + 3599_999,
		}
	}
	return out
}

func waveStep(i int) float64 { return 0.012 * math.Sin(float64(i)/9) }

func baseParams() replayParams {
	return replayParamsFromStrategy(store.StrategyConfig{
		Indicators: store.IndicatorConfig{EMAPeriods: []int{5, 13}},
		RiskControl: store.RiskControlConfig{
			MaxPositions: 2, BTCETHMaxLeverage: 5, AltcoinMaxLeverage: 3,
			BTCETHMaxPositionValueRatio: 1, AltcoinMaxPositionValueRatio: 0.5,
			MaxMarginUsage: 0.9, MinPositionSize: 10, MinRiskRewardRatio: 2,
		},
	}, 1000, 5, 2)
}

func TestReplayEquityMatchesTradePnL(t *testing.T) {
	series := []replaySeries{
		{Symbol: "BTC", Bars: synthBars(400, 50000, waveStep)},
		{Symbol: "SOL", Bars: synthBars(400, 150, func(i int) float64 { return waveStep(i + 7) })},
	}
	res := runStrategyReplay(series, baseParams())
	if len(res.Trades) < 4 {
		t.Fatalf("expected several trades on a wave series, got %d", len(res.Trades))
	}
	sum := 0.0
	longs, shorts := 0, 0
	for _, tr := range res.Trades {
		sum += tr.PnL
		if tr.Side == "long" {
			longs++
		} else {
			shorts++
		}
	}
	if longs == 0 || shorts == 0 {
		t.Fatalf("expected both sides, got long=%d short=%d", longs, shorts)
	}
	if diff := math.Abs(1000 + sum - res.FinalEq); diff > 0.05*float64(len(res.Trades)) {
		t.Fatalf("final equity %.2f != initial + Σpnl %.2f", res.FinalEq, 1000+sum)
	}
	if res.FeesTotal <= 0 {
		t.Fatalf("fees should be charged")
	}
}

func TestReplayRespectsMaxPositions(t *testing.T) {
	syms := []string{"BTC", "ETH", "SOL", "DOGE"}
	series := make([]replaySeries, 0, len(syms))
	for k, s := range syms {
		off := k
		series = append(series, replaySeries{Symbol: s, Bars: synthBars(300, 100, func(i int) float64 { return waveStep(i + off) })})
	}
	p := baseParams()
	p.MaxPositions = 2
	res := runStrategyReplay(series, p)
	for _, a := range res.Trades {
		concurrent := 0
		for _, b := range res.Trades {
			if b.EntryTime <= a.EntryTime && b.ExitTime > a.EntryTime {
				concurrent++
			}
		}
		if concurrent > 2 {
			t.Fatalf("%d concurrent positions at %d, cap is 2", concurrent, a.EntryTime)
		}
	}
}

// rallyThenGap: slow drift down, a short rally (long entry on the cross),
// then a single gap-down bar.
func rallyThenGap(rally int, gap float64, after float64) []market.Candle {
	return synthBars(200, 100, func(i int) float64 {
		switch {
		case i < 60:
			return -0.002
		case i < 60+rally:
			return 0.006
		case i == 60+rally:
			return gap
		default:
			return after
		}
	})
}

func TestReplayStopLossFillsAtStop(t *testing.T) {
	res := runStrategyReplay([]replaySeries{{Symbol: "BTC", Bars: rallyThenGap(6, -0.06, 0)}}, baseParams())
	if len(res.Trades) == 0 || res.Trades[0].Side != "long" {
		t.Fatalf("expected a long entry on the rally, got %+v", res.Trades)
	}
	first := res.Trades[0]
	if first.Reason != "stop_loss" {
		t.Fatalf("gap-down should hit the stop, got %+v", first)
	}
	if first.PnL >= 0 || first.ExitPrice > first.StopLoss {
		t.Fatalf("stop fill should be at/below the stop with a loss: %+v", first)
	}
}

func TestReplayDrawdownGateHalts(t *testing.T) {
	p := baseParams()
	p.ATRStopMult = 100 // stop capped near liquidation, so the gate acts first
	p.RewardRisk = 10   // keep the take-profit out of reach during the rally
	p.MaxDrawdownPct = 5
	// Long rally keeps fast EMA well above slow, so the gap bar trips the
	// gate before any signal exit.
	res := runStrategyReplay([]replaySeries{{Symbol: "BTC", Bars: rallyThenGap(40, -0.03, -0.01)}}, p)
	if !res.Halted || len(res.GateEvents) == 0 || res.GateEvents[0].Gate != "max_drawdown" {
		t.Fatalf("expected drawdown halt, events=%+v trades=%+v", res.GateEvents, res.Trades)
	}
	gate := res.GateEvents[0]
	for _, tr := range res.Trades {
		if tr.EntryTime > gate.Time {
			t.Fatalf("trade opened after drawdown halt: %+v", tr)
		}
	}
	if len(res.Trades) == 0 {
		t.Fatal("expected the rally trade before the halt")
	}
}

func TestSummarizeReplay(t *testing.T) {
	trades := []replayTrade{
		{Symbol: "BTC", Side: "long", PnL: 30, Reason: "take_profit", BarsHeld: 4},
		{Symbol: "BTC", Side: "short", PnL: -10, Reason: "stop_loss", BarsHeld: 2},
		{Symbol: "ETH", Side: "long", PnL: -10, Reason: "signal_exit", BarsHeld: 6},
	}
	st, per := summarizeReplay(trades, map[string]float64{"BTC": 5, "ETH": -2})
	if st.Trades != 3 || st.Wins != 1 || st.ProfitFactor != 1.5 {
		t.Fatalf("unexpected stats %+v", st)
	}
	if st.LongTrades != 2 || st.ShortTrades != 1 || st.ExitReasons["stop_loss"] != 1 {
		t.Fatalf("unexpected side/reason split %+v", st)
	}
	if len(per) != 2 || per[0].Symbol != "BTC" || per[0].PnL != 20 || per[0].BenchmarkPct != 5 {
		t.Fatalf("unexpected per-symbol %+v", per)
	}
}

func TestAIDecisionReplayOpensAndCloses(t *testing.T) {
	bars := synthBars(80, 100, func(int) float64 { return 0.002 })
	series := []replaySeries{{Symbol: "BTCUSDT", Bars: bars}}
	p := baseParams()
	openAt := bars[20].OpenTime + 60_000
	closeAt := bars[40].OpenTime + 60_000
	events := []aiReplayEvent{
		{Time: openAt, Cycle: 1, Actions: []store.DecisionAction{{
			Action: "open_long", Symbol: "BTCUSDT", Leverage: 3, StopLoss: 90, TakeProfit: 130, Success: true,
		}}},
		{Time: closeAt, Cycle: 2, Actions: []store.DecisionAction{{
			Action: "close_long", Symbol: "BTCUSDT", Success: true,
		}}},
	}
	res := runAIDecisionReplay(series, p, events, "binance")
	if len(res.Trades) == 0 {
		t.Fatal("expected at least one AI replay trade")
	}
	found := false
	for _, tr := range res.Trades {
		if tr.Symbol == "BTCUSDT" && tr.Side == "long" && tr.Reason == "signal_exit" {
			found = true
			if tr.StopLoss != 90 || tr.TakeProfit != 130 {
				t.Fatalf("decision SL/TP not kept: %+v", tr)
			}
		}
	}
	if !found {
		t.Fatalf("close_long did not produce signal_exit: %+v", res.Trades)
	}
}

func TestBacktestUniverseAndSymbols(t *testing.T) {
	got := backtestUniverse(nil, "", store.CoinSourceConfig{StaticCoins: []string{"BTCUSDT", "ETHUSDT"}}, "hyperliquid")
	if len(got) != 2 || got[0] != "BTC" || got[1] != "ETH" {
		t.Fatalf("hyperliquid universe = %v", got)
	}
	got = backtestUniverse([]string{"btc, eth", "BTC"}, "", store.CoinSourceConfig{}, "binance")
	if len(got) != 2 || got[0] != "BTC" || got[1] != "ETH" {
		t.Fatalf("explicit universe = %v", got)
	}
	cases := map[[2]string]string{
		{"binance", "BTC"}:       "BTCUSDT",
		{"okx", "eth"}:           "ETH-USDT-SWAP",
		{"gate", "SOL"}:          "SOL_USDT",
		{"kucoin", "BTC"}:        "XBTUSDTM",
		{"binance", "BTCUSDT"}:   "BTCUSDT",
		{"okx", "BTC-USDT-SWAP"}: "BTC-USDT-SWAP",
	}
	for in, want := range cases {
		if got := market.CEXVenueSymbol(in[0], in[1]); got != want {
			t.Fatalf("CEXVenueSymbol(%s,%s) = %s want %s", in[0], in[1], got, want)
		}
	}
}

func TestSummarizeCandlesTrend(t *testing.T) {
	bars := synthBars(96, 100, func(int) float64 { return 0.004 })
	s := summarizeCandles(bars)
	if s["trend"] != "up" {
		t.Fatalf("trend = %v", s["trend"])
	}
	if rsi, _ := s["rsi14"].(float64); rsi < 70 {
		t.Fatalf("rsi on steady rally should be high, got %v", rsi)
	}
	if pct, _ := s["window_change_pct"].(float64); pct <= 0 {
		t.Fatalf("window change should be positive, got %v", pct)
	}
	ctx := &chatMarketContext{Symbol: "BTC", Exchange: "hyperliquid", Interval: "1h", AsOf: "now", Summary: s}
	for _, b := range bars[len(bars)-30:] {
		ctx.Candles = append(ctx.Candles, map[string]any{"openTime": b.OpenTime, "open": b.Open, "high": b.High, "low": b.Low, "close": b.Close, "volume": b.Volume})
	}
	text := ctx.promptText()
	if want := "Last 24 candles"; !contains(text, want) {
		t.Fatalf("prompt missing %q:\n%s", want, text)
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (func() bool {
		for i := 0; i+len(sub) <= len(s); i++ {
			if s[i:i+len(sub)] == sub {
				return true
			}
		}
		return false
	})()
}
