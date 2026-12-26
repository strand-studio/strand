package api

import (
	"strings"

	"strand/internal/store"
)

func strategyIsGrid(st *store.Store, userID, strategyID string) bool {
	if st == nil {
		return false
	}
	strategyID = strings.TrimSpace(strategyID)
	if strategyID == "" {
		return false
	}
	strat, err := st.Strategy().Get(userID, strategyID)
	if err != nil || strat == nil {
		return false
	}
	cfg, err := strat.ParseConfig()
	if err != nil || cfg == nil {
		return false
	}
	return storeStrategyIsGrid(cfg)
}

func storeStrategyIsGrid(cfg *store.StrategyConfig) bool {
	if cfg == nil {
		return false
	}
	if cfg.GridConfig != nil && strings.TrimSpace(cfg.GridConfig.Symbol) != "" {
		return true
	}
	switch strings.ToLower(strings.TrimSpace(cfg.StrategyType)) {
	case "grid", "grid_strategy", "grid-trading", "grid trading", "grid_trading", "grid strategy":
		return true
	default:
		return false
	}
}
