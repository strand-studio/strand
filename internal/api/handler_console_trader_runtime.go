package api

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

// traderRuntimeBody lists every knob a running Autopilot picks up without a
// restart. Risk fields patch the linked strategy's risk_control, which the
// trader re-reads on reload and at the start of each cycle.
type traderRuntimeBody struct {
	ScanIntervalMinutes  *int     `json:"scan_interval_minutes"`
	BTCETHLeverage       *int     `json:"btc_eth_leverage"`
	AltcoinLeverage      *int     `json:"altcoin_leverage"`
	MaxPositions         *int     `json:"max_positions"`
	MaxMarginUsage       *float64 `json:"max_margin_usage"`
	BTCETHPositionRatio  *float64 `json:"btc_eth_position_ratio"`
	AltcoinPositionRatio *float64 `json:"altcoin_position_ratio"`
	MinConfidence        *int     `json:"min_confidence"`
	MinRiskRewardRatio   *float64 `json:"min_risk_reward_ratio"`
	DailyLossLimitPct    *float64 `json:"daily_loss_limit_pct"`
	MaxDrawdownPct       *float64 `json:"max_drawdown_pct"`
}

func (b traderRuntimeBody) touchesStrategy() bool {
	return b.BTCETHLeverage != nil || b.AltcoinLeverage != nil || b.MaxPositions != nil ||
		b.MaxMarginUsage != nil || b.BTCETHPositionRatio != nil || b.AltcoinPositionRatio != nil ||
		b.MinConfidence != nil || b.MinRiskRewardRatio != nil ||
		b.DailyLossLimitPct != nil || b.MaxDrawdownPct != nil
}

func (b traderRuntimeBody) empty() bool {
	return b.ScanIntervalMinutes == nil && !b.touchesStrategy()
}

// applyRuntimeRisk writes the requested fields into rc, then clamps them to the
// same bounds the strategy editor enforces. Hard gates accept 0 (disabled)..100.
func applyRuntimeRisk(rc *store.RiskControlConfig, b traderRuntimeBody) {
	if b.BTCETHLeverage != nil && *b.BTCETHLeverage > 0 {
		rc.BTCETHMaxLeverage = *b.BTCETHLeverage
	}
	if b.AltcoinLeverage != nil && *b.AltcoinLeverage > 0 {
		rc.AltcoinMaxLeverage = *b.AltcoinLeverage
	}
	if b.MaxPositions != nil && *b.MaxPositions > 0 {
		rc.MaxPositions = *b.MaxPositions
	}
	if b.MaxMarginUsage != nil && *b.MaxMarginUsage > 0 {
		v := *b.MaxMarginUsage
		if v > 1 { // accept percent input
			v /= 100
		}
		rc.MaxMarginUsage = v
	}
	if b.BTCETHPositionRatio != nil && *b.BTCETHPositionRatio > 0 {
		rc.BTCETHMaxPositionValueRatio = *b.BTCETHPositionRatio
	}
	if b.AltcoinPositionRatio != nil && *b.AltcoinPositionRatio > 0 {
		rc.AltcoinMaxPositionValueRatio = *b.AltcoinPositionRatio
	}
	if b.MinConfidence != nil && *b.MinConfidence > 0 {
		rc.MinConfidence = *b.MinConfidence
	}
	if b.MinRiskRewardRatio != nil && *b.MinRiskRewardRatio > 0 {
		rc.MinRiskRewardRatio = *b.MinRiskRewardRatio
	}
	if b.DailyLossLimitPct != nil {
		rc.DailyLossLimitPct = clampPct(*b.DailyLossLimitPct)
	}
	if b.MaxDrawdownPct != nil {
		rc.MaxDrawdownPct = clampPct(*b.MaxDrawdownPct)
	}
}

func clampPct(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

func runtimeRiskJSON(rc store.RiskControlConfig) gin.H {
	return gin.H{
		"btc_eth_leverage":       rc.BTCETHMaxLeverage,
		"altcoin_leverage":       rc.AltcoinMaxLeverage,
		"max_positions":          rc.MaxPositions,
		"max_margin_usage":       rc.MaxMarginUsage,
		"btc_eth_position_ratio": rc.BTCETHMaxPositionValueRatio,
		"altcoin_position_ratio": rc.AltcoinMaxPositionValueRatio,
		"min_confidence":         rc.MinConfidence,
		"min_risk_reward_ratio":  rc.MinRiskRewardRatio,
		"daily_loss_limit_pct":   rc.DailyLossLimitPct,
		"max_drawdown_pct":       rc.MaxDrawdownPct,
	}
}

func (s *Service) consoleTraderRuntime(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	tr, err := st.Trader().GetByID(id)
	if err != nil || tr == nil || tr.UserID != userID {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found", "error_key": "trader.not_found"})
		return
	}
	var body traderRuntimeBody
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	if body.empty() {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "runtime fields required", "error_key": "trader.runtime.invalid"})
		return
	}
	if body.ScanIntervalMinutes != nil && *body.ScanIntervalMinutes <= 0 {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "scan_interval_minutes must be positive", "error_key": "trader.runtime.invalid"})
		return
	}
	strategyID := strings.TrimSpace(tr.StrategyID)
	if body.touchesStrategy() && strategyID == "" {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "trader has no strategy to update", "error_key": "trader.runtime.no_strategy"})
		return
	}

	scanApplied := false
	if body.ScanIntervalMinutes != nil {
		scan := *body.ScanIntervalMinutes
		if scan > 24*60 {
			scan = 24 * 60
		}
		tr.ScanIntervalMinutes = scan
		scanApplied = true
	}
	if body.BTCETHLeverage != nil && *body.BTCETHLeverage > 0 {
		tr.BTCETHLeverage = *body.BTCETHLeverage
	}
	if body.AltcoinLeverage != nil && *body.AltcoinLeverage > 0 {
		tr.AltcoinLeverage = *body.AltcoinLeverage
	}

	var risk *store.RiskControlConfig
	if body.touchesStrategy() {
		strat, err := st.Strategy().Get(userID, strategyID)
		if err != nil || strat == nil {
			writeJSON(c, http.StatusNotFound, gin.H{"error": "strategy not found", "error_key": "trader.runtime.no_strategy"})
			return
		}
		cfg, perr := strat.ParseConfig()
		if perr != nil || cfg == nil {
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "strategy config unreadable", "error_key": "trader.runtime.invalid"})
			return
		}
		applyRuntimeRisk(&cfg.RiskControl, body)
		cfg.ClampLimits()
		raw, merr := json.Marshal(cfg)
		if merr != nil {
			writeErr(c, http.StatusInternalServerError, merr)
			return
		}
		strat.Config = string(raw)
		strat.UpdatedAt = time.Now().UTC()
		if err := st.Strategy().Update(strat); err != nil {
			writeErr(c, http.StatusInternalServerError, err)
			return
		}
		tr.BTCETHLeverage = cfg.RiskControl.BTCETHMaxLeverage
		tr.AltcoinLeverage = cfg.RiskControl.AltcoinMaxLeverage
		rc := cfg.RiskControl
		risk = &rc
	}

	tr.UpdatedAt = time.Now().UTC()
	if err := st.Trader().Update(tr); err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}

	// Every loaded trader on this strategy reloads now; this one also takes
	// the new scan interval immediately.
	appliedLive := false
	shared := make([]gin.H, 0)
	tm := s.eng.Traders()
	if tm != nil {
		if at, err := tm.GetTrader(id); err == nil && at != nil {
			if scanApplied {
				at.SetScanInterval(time.Duration(tr.ScanIntervalMinutes) * time.Minute)
				appliedLive = true
			}
			if risk != nil && at.ForceReloadStrategyConfig() == nil {
				appliedLive = true
			}
		}
	}
	if risk != nil {
		if list, err := st.Trader().List(userID); err == nil {
			for _, other := range list {
				if other == nil || other.ID == id || strings.TrimSpace(other.StrategyID) != strategyID {
					continue
				}
				reloaded := false
				if tm != nil {
					if at, err := tm.GetTrader(other.ID); err == nil && at != nil {
						reloaded = at.ForceReloadStrategyConfig() == nil
					}
				}
				shared = append(shared, gin.H{
					"trader_id":   other.ID,
					"trader_name": other.Name,
					"is_running":  other.IsRunning,
					"reloaded":    reloaded,
				})
			}
		}
	}

	out := gin.H{
		"ok":                    true,
		"scan_interval_minutes": tr.ScanIntervalMinutes,
		"btc_eth_leverage":      tr.BTCETHLeverage,
		"altcoin_leverage":      tr.AltcoinLeverage,
		"applied_live":          appliedLive,
		"is_running":            tr.IsRunning,
		"shared_traders":        shared,
	}
	if risk != nil {
		out["risk_control"] = runtimeRiskJSON(*risk)
	}
	writeJSON(c, http.StatusOK, out)
}
