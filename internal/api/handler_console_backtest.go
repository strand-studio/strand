package api

import (
	"context"
	"math"
	"net/http"
	"strings"
	"time"

	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

type backtestPoint struct {
	Time   int64   `json:"time"`
	Equity float64 `json:"equity"`
	Close  float64 `json:"close,omitempty"`
	Signal string  `json:"signal,omitempty"`
}

const (
	backtestMaxSymbols = 5
	backtestMaxBars    = 1000
	backtestCurvePts   = 400
)

func (s *Service) consoleStrategyBacktest(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := strings.TrimSpace(c.Param("id"))
	strat, err := st.Strategy().Get(userID, id)
	if err != nil || strat == nil {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "strategy not found"})
		return
	}

	var body struct {
		Symbol         string   `json:"symbol"`
		Symbols        []string `json:"symbols"`
		Exchange       string   `json:"exchange"`
		Interval       string   `json:"interval"`
		LookbackBars   int      `json:"lookback_bars"`
		InitialBalance float64  `json:"initial_balance"`
		FeeBps         *float64 `json:"fee_bps"`
		SlippageBps    *float64 `json:"slippage_bps"`
		Mode           string   `json:"mode"`
		TraderID       string   `json:"trader_id"`
	}
	_ = c.ShouldBindJSON(&body)

	parsed, parseErr := strat.ParseConfig()
	if parseErr != nil || parsed == nil {
		parsed = &store.StrategyConfig{}
	}
	cfg := *parsed
	cfg.ClampLimits()

	exchange := normalizeExchangeQuery(firstNonEmptyBT(strings.ToLower(strings.TrimSpace(body.Exchange)), "hyperliquid"))
	symbols := backtestUniverse(body.Symbols, body.Symbol, cfg.CoinSource, exchange)
	interval := strings.TrimSpace(body.Interval)
	if interval == "" {
		interval = firstNonEmptyBT(cfg.Indicators.Klines.PrimaryTimeframe, "1h")
	}
	lookback := body.LookbackBars
	if lookback <= 0 {
		lookback = 500
	}
	if lookback < 120 {
		lookback = 120
	}
	if lookback > backtestMaxBars {
		lookback = backtestMaxBars
	}
	initial := body.InitialBalance
	if initial <= 0 {
		initial = 1000
	}
	feeBps := 5.0
	if body.FeeBps != nil && *body.FeeBps >= 0 && *body.FeeBps <= 50 {
		feeBps = *body.FeeBps
	}
	slipBps := 2.0
	if body.SlippageBps != nil && *body.SlippageBps >= 0 && *body.SlippageBps <= 100 {
		slipBps = *body.SlippageBps
	}
	params := replayParamsFromStrategy(cfg, initial, feeBps, slipBps)

	ctx, cancel := context.WithTimeout(c.Request.Context(), 45*time.Second)
	defer cancel()
	series := make([]replaySeries, 0, len(symbols))
	skipped := make([]gin.H, 0)
	for _, sym := range symbols {
		bars, ferr := s.fetchOHLC(ctx, exchange, sym, interval, lookback)
		if ferr != nil || len(bars) < params.EMASlow+20 {
			skipped = append(skipped, gin.H{"symbol": sym, "reason": firstNonEmptyBT(errString(ferr), "not enough bars")})
			continue
		}
		series = append(series, replaySeries{Symbol: sym, Bars: bars})
	}
	if len(series) == 0 {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error":   "not enough kline data for backtest",
			"skipped": skipped,
		})
		return
	}

	mode := strings.ToLower(strings.TrimSpace(body.Mode))
	if mode == "" {
		mode = "rule"
	}
	var (
		res            replayResult
		decisionCycles int
		traderID       string
		traderName     string
	)
	if mode == "ai" || mode == "ai_decision_replay" {
		traderID = strings.TrimSpace(body.TraderID)
		if traderID == "" {
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "trader_id is required for AI decision replay"})
			return
		}
		tr, terr := st.Trader().GetByID(traderID)
		if terr != nil || tr == nil || tr.UserID != userID {
			writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found"})
			return
		}
		traderName = tr.Name
		winStart, winEnd := replayWindowTimes(series)
		records, rerr := st.Decision().ListRecordsInRange(traderID, winStart, winEnd, 5000)
		if rerr != nil {
			writeErr(c, http.StatusInternalServerError, rerr)
			return
		}
		events := decisionsToEvents(records)
		decisionCycles = len(events)
		if decisionCycles == 0 {
			writeJSON(c, http.StatusBadRequest, gin.H{
				"error": "no successful AI decisions in this window — run Autopilot on this trader first, or widen lookback",
			})
			return
		}
		res = runAIDecisionReplay(series, params, events, exchange)
		mode = "ai_decision_replay"
	} else {
		res = runStrategyReplay(series, params)
		mode = "strategy_rule_replay"
	}
	stats, perSymbol := summarizeReplay(res.Trades, res.Benchmark)
	start, end := replayWindow(series)

	pnl := res.FinalEq - initial
	benchAvg := 0.0
	for _, v := range res.Benchmark {
		benchAvg += v
	}
	if len(res.Benchmark) > 0 {
		benchAvg /= float64(len(res.Benchmark))
	}
	gateHits := make([]string, 0, len(res.GateEvents))
	for _, g := range res.GateEvents {
		gateHits = append(gateHits, g.Gate)
	}
	tradeLog := res.Trades
	if len(tradeLog) > 300 {
		tradeLog = tradeLog[len(tradeLog)-300:]
	}

	out := gin.H{
		"strategy_id":      strat.ID,
		"strategy_name":    strat.Name,
		"symbol":           series[0].Symbol,
		"symbols":          symbolsOf(series),
		"skipped":          skipped,
		"exchange":         exchange,
		"interval":         interval,
		"lookback_bars":    lookback,
		"window_start":     start,
		"window_end":       end,
		"initial_balance":  initial,
		"final_equity":     res.FinalEq,
		"total_pnl":        round2(pnl),
		"total_pnl_pct":    round2(pnl / initial * 100),
		"benchmark_pct":    round2(benchAvg),
		"trades":           stats.Trades,
		"win_rate_pct":     stats.WinRatePct,
		"max_drawdown_pct": res.MaxDDPct,
		"exposure_pct":     res.ExposurePct,
		"fees_total":       round2(res.FeesTotal),
		"stats":            stats,
		"per_symbol":       perSymbol,
		"trade_log":        tradeLog,
		"gate_events":      res.GateEvents,
		"hard_gates": gin.H{
			"daily_loss_limit_pct": params.DailyLossPct,
			"max_drawdown_pct":     params.MaxDrawdownPct,
			"hits":                 uniqueStrings(gateHits),
			"stopped":              res.Halted,
		},
		"assumptions": gin.H{
			"fee_bps":          feeBps,
			"slippage_bps":     slipBps,
			"ema_fast":         params.EMAFast,
			"ema_slow":         params.EMASlow,
			"rsi_period":       params.RSIPeriod,
			"atr_period":       params.ATRPeriod,
			"atr_stop_mult":    params.ATRStopMult,
			"reward_risk":      params.RewardRisk,
			"max_positions":    params.MaxPositions,
			"max_margin_usage": params.MaxMarginUsage,
			"major_leverage":   params.MajorLeverage,
			"alt_leverage":     params.AltLeverage,
			"major_ratio":      params.MajorRatio,
			"alt_ratio":        params.AltRatio,
			"min_position":     params.MinPosition,
			"daily_loss_pct":   params.DailyLossPct,
			"max_drawdown_pct": params.MaxDrawdownPct,
		},
		"ema_fast":     params.EMAFast,
		"ema_slow":     params.EMASlow,
		"method":       mode,
		"note":         backtestNote(mode),
		"equity_curve": downsampleCurve(res.Curve, backtestCurvePts),
		"ran_at":       time.Now().UTC(),
	}
	if mode == "ai_decision_replay" {
		out["trader_id"] = traderID
		out["trader_name"] = traderName
		out["decision_cycles"] = decisionCycles
	}
	writeJSON(c, http.StatusOK, out)
}

func backtestNote(mode string) string {
	if mode == "ai_decision_replay" {
		return "Bar-by-bar replay of stored Autopilot decisions on one shared account: AI open/close actions, decision stop-loss and take-profit when present, otherwise ATR stops with the strategy reward:risk, plus leverage, sizing, margin cap, max positions, fees, slippage and both hard gates."
	}
	return "Bar-by-bar replay of this strategy's execution envelope on one shared account: leverage, position sizing, margin cap, max positions, ATR stops with the strategy reward:risk, fees, slippage and both hard gates. Entries use EMA cross with the RSI filter as a deterministic stand-in for the AI signal."
}

// backtestUniverse picks symbols: explicit list, then single symbol, then the
// strategy's static coins, then a BTC/ETH/SOL default.
func backtestUniverse(list []string, single string, src store.CoinSourceConfig, exchange string) []string {
	raw := make([]string, 0, backtestMaxSymbols)
	for _, s := range list {
		raw = append(raw, strings.Split(s, ",")...)
	}
	if len(raw) == 0 && strings.TrimSpace(single) != "" {
		raw = strings.Split(single, ",")
	}
	if len(raw) == 0 && len(src.StaticCoins) > 0 {
		raw = append(raw, src.StaticCoins...)
	}
	if len(raw) == 0 {
		raw = []string{"BTC", "ETH", "SOL"}
	}
	seen := map[string]bool{}
	out := make([]string, 0, backtestMaxSymbols)
	for _, s := range raw {
		sym := backtestSymbolFor(exchange, s)
		if sym == "" || seen[sym] {
			continue
		}
		seen[sym] = true
		out = append(out, sym)
		if len(out) >= backtestMaxSymbols {
			break
		}
	}
	return out
}

// backtestSymbolFor maps strategy coins ("BTCUSDT") to the venue's candle key.
func backtestSymbolFor(exchange, sym string) string {
	sym = strings.ToUpper(strings.TrimSpace(sym))
	if sym == "" {
		return ""
	}
	switch exchange {
	case "hyperliquid", "lighter", "aster":
		if strings.HasPrefix(strings.ToLower(sym), "xyz:") {
			return "xyz:" + sym[4:]
		}
		for _, q := range []string{"USDT", "USDC"} {
			if strings.HasSuffix(sym, q) && len(sym) > len(q) {
				return strings.TrimSuffix(sym, q)
			}
		}
	}
	return sym
}

func symbolsOf(series []replaySeries) []string {
	out := make([]string, 0, len(series))
	for _, s := range series {
		out = append(out, s.Symbol)
	}
	return out
}

func backtestEMAPeriods(ind store.IndicatorConfig) (fast, slow int) {
	fast, slow = 20, 50
	if len(ind.EMAPeriods) >= 2 {
		a, b := ind.EMAPeriods[0], ind.EMAPeriods[1]
		if a > 0 && b > 0 && a != b {
			if a < b {
				return a, b
			}
			return b, a
		}
	}
	if len(ind.EMAPeriods) == 1 && ind.EMAPeriods[0] > 1 {
		fast = ind.EMAPeriods[0]
		slow = fast * 2
	}
	return fast, slow
}

func isMajorBacktestSymbol(symbol string) bool {
	s := strings.ToUpper(strings.TrimSpace(symbol))
	s = strings.TrimSuffix(s, "-USDT-SWAP")
	s = strings.TrimSuffix(s, "_USDT")
	s = strings.TrimSuffix(s, "USDTM")
	s = strings.TrimSuffix(s, "USDT")
	switch s {
	case "BTC", "ETH", "XBT":
		return true
	default:
		return false
	}
}

func uniqueStrings(in []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(in))
	for _, v := range in {
		if _, ok := seen[v]; ok {
			continue
		}
		seen[v] = struct{}{}
		out = append(out, v)
	}
	return out
}

func firstNonEmptyBT(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func errString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
