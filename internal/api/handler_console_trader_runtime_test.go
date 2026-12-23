package api

import (
	"testing"

	"strand/internal/store"
)

func TestApplyRuntimeRiskClampsAndConverts(t *testing.T) {
	ip := func(v int) *int { return &v }
	fp := func(v float64) *float64 { return &v }
	cfg := store.StrategyConfig{RiskControl: store.RiskControlConfig{
		MaxPositions: 3, BTCETHMaxLeverage: 5, AltcoinMaxLeverage: 3,
		MaxMarginUsage: 0.9, DailyLossLimitPct: 10, MaxDrawdownPct: 20,
		MinConfidence: 70, MinRiskRewardRatio: 2, MinPositionSize: 12,
		BTCETHMaxPositionValueRatio: 1, AltcoinMaxPositionValueRatio: 1,
	}}
	applyRuntimeRisk(&cfg.RiskControl, traderRuntimeBody{
		MaxPositions:      ip(50), // above cap → clamped to store.MaxPositions
		MaxMarginUsage:    fp(60), // percent input → 0.6
		MinConfidence:     ip(80),
		DailyLossLimitPct: fp(0),   // 0 disables the gate
		MaxDrawdownPct:    fp(250), // clamped to 100
		BTCETHLeverage:    ip(99),  // clamped to MaxBTCETHLeverage
		AltcoinLeverage:   nil,     // untouched
	})
	cfg.ClampLimits()
	rc := cfg.RiskControl
	if rc.MaxPositions != store.MaxPositions {
		t.Fatalf("max positions = %d", rc.MaxPositions)
	}
	if rc.MaxMarginUsage != 0.6 {
		t.Fatalf("margin usage = %v", rc.MaxMarginUsage)
	}
	if rc.MinConfidence != 80 || rc.DailyLossLimitPct != 0 || rc.MaxDrawdownPct != 100 {
		t.Fatalf("unexpected risk %+v", rc)
	}
	if rc.BTCETHMaxLeverage != store.MaxBTCETHLeverage || rc.AltcoinMaxLeverage != 3 {
		t.Fatalf("leverage = %d/%d", rc.BTCETHMaxLeverage, rc.AltcoinMaxLeverage)
	}
	if (traderRuntimeBody{}).empty() != true || (traderRuntimeBody{MaxDrawdownPct: fp(5)}).touchesStrategy() != true {
		t.Fatal("body helpers misreport")
	}
}
