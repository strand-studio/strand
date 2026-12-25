package api

import "testing"

func TestValidateStrategyConfigJSON(t *testing.T) {
	if err := validateStrategyConfigJSON(`{"strategy_type":"ai_trading"}`); err != nil {
		t.Fatalf("ai config: %v", err)
	}
	ok := `{"strategy_type":"grid_trading","grid_config":{"symbol":"BTCUSDT","grid_count":10,"total_investment":100,"leverage":2,"use_atr_bounds":true,"atr_multiplier":2,"distribution":"gaussian"}}`
	if err := validateStrategyConfigJSON(ok); err != nil {
		t.Fatalf("valid grid: %v", err)
	}
	bad := []string{
		`{"strategy_type":"grid_trading"}`,
		`{"strategy_type":"grid_trading","grid_config":{"symbol":"","grid_count":10,"total_investment":100,"leverage":2,"use_atr_bounds":true,"atr_multiplier":2}}`,
		`{"strategy_type":"grid_trading","grid_config":{"symbol":"BTCUSDT","grid_count":2,"total_investment":100,"leverage":2,"use_atr_bounds":true,"atr_multiplier":2}}`,
		`{"strategy_type":"grid_trading","grid_config":{"symbol":"BTCUSDT","grid_count":10,"total_investment":0,"leverage":2,"use_atr_bounds":true,"atr_multiplier":2}}`,
		`{"strategy_type":"grid_trading","grid_config":{"symbol":"BTCUSDT","grid_count":10,"total_investment":100,"leverage":50,"use_atr_bounds":true,"atr_multiplier":2}}`,
		`{"strategy_type":"grid_trading","grid_config":{"symbol":"BTCUSDT","grid_count":10,"total_investment":100,"leverage":2,"use_atr_bounds":false,"lower_price":100,"upper_price":90}}`,
	}
	for _, raw := range bad {
		if err := validateStrategyConfigJSON(raw); err == nil {
			t.Fatalf("expected rejection: %s", raw)
		}
	}
}
