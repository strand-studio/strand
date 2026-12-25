package api

import (
	"encoding/json"
	"fmt"
	"strings"

	"strand/internal/store"
)

// validateStrategyConfigJSON rejects a grid strategy the runtime cannot start.
// AI strategies are left unchanged.
func validateStrategyConfigJSON(raw string) error {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw == "{}" {
		return nil
	}
	var cfg store.StrategyConfig
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		return fmt.Errorf("invalid strategy config")
	}
	if cfg.StrategyType != "grid_trading" && cfg.GridConfig == nil {
		return nil
	}
	if cfg.GridConfig == nil {
		return fmt.Errorf("grid_config required")
	}
	g := cfg.GridConfig
	if strings.TrimSpace(g.Symbol) == "" {
		return fmt.Errorf("grid symbol required")
	}
	if g.GridCount < 5 || g.GridCount > 50 {
		return fmt.Errorf("grid_count must be between 5 and 50")
	}
	if g.TotalInvestment <= 0 {
		return fmt.Errorf("total_investment must be positive")
	}
	if g.Leverage < 1 || g.Leverage > 20 {
		return fmt.Errorf("leverage must be between 1 and 20")
	}
	switch g.Distribution {
	case "", "uniform", "gaussian", "pyramid":
	default:
		return fmt.Errorf("distribution must be uniform, gaussian, or pyramid")
	}
	if g.UseATRBounds {
		if g.ATRMultiplier <= 0 {
			return fmt.Errorf("atr_multiplier must be positive")
		}
	} else if g.LowerPrice <= 0 || g.UpperPrice <= g.LowerPrice {
		return fmt.Errorf("upper_price must be greater than lower_price")
	}
	return nil
}
