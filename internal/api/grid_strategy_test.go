package api

import (
	"net/http"
	"path/filepath"
	"testing"

	"strand/internal/auth"
	"strand/internal/engine"
	"strand/internal/settings"
	"strand/internal/store"
)

func TestStrategyIsGrid(t *testing.T) {
	if storeStrategyIsGrid(&store.StrategyConfig{StrategyType: "ai_trading"}) {
		t.Fatal("ai strategy should not be grid")
	}
	if !storeStrategyIsGrid(&store.StrategyConfig{StrategyType: "grid_trading"}) {
		t.Fatal("grid_trading should be grid")
	}
	if !storeStrategyIsGrid(&store.StrategyConfig{
		GridConfig: &store.GridStrategyConfig{Symbol: "BTCUSDT"},
	}) {
		t.Fatal("grid_config symbol should count as grid")
	}
}

func TestGridLaunchSkipsAIAndPaperTrader(t *testing.T) {
	auth.SetJWTSecret("test-secret-grid-0123456789abcdef")
	dir := t.TempDir()
	st, err := store.New(filepath.Join(dir, "test.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	eng := engine.NewEngine(settings.Settings{})
	eng.UseStoreForTest(st)
	svc := NewService(eng, "test").(*Service)
	cfg := settings.Settings{}
	cfg.API.Mode = "test"
	cfg.Data.Dir = dir
	e := e2eClient{t: t, h: Handler(svc, cfg)}

	tok, userID := e.register("grid@example.com")

	code, strat := e.do(http.MethodPost, "/api/strategies", tok, map[string]any{
		"name": "Grid BTC",
		"config": map[string]any{
			"strategy_type": "grid_trading",
			"grid_config": map[string]any{
				"symbol": "BTCUSDT", "grid_count": 10, "total_investment": 100,
				"leverage": 2, "use_atr_bounds": true, "atr_multiplier": 2, "distribution": "gaussian",
			},
		},
	})
	if code != http.StatusOK {
		t.Fatalf("create grid strategy: %d %v", code, strat)
	}
	strategyID, _ := strat["id"].(string)
	if strategyID == "" {
		t.Fatalf("strategy id missing: %v", strat)
	}

	exID, err := st.Exchange().Create(userID, "paper", "Paper Grid", true,
		"", "", "", false, "", false, false, "", "", "", "", "", "", 0)
	if err != nil {
		t.Fatalf("create paper exchange: %v", err)
	}
	_ = st.Exchange().SetPaperBalance(userID, exID, 10000)
	_ = st.SavePaperBook(exID, userID, 10000, "{}")

	code, pre := e.do(http.MethodPost, "/api/launch/preflight", tok, map[string]any{
		"exchange_id": exID,
		"strategy_id": strategyID,
	})
	if code != http.StatusOK {
		t.Fatalf("preflight: %d %v", code, pre)
	}
	if pre["ready"] != true {
		t.Fatalf("grid + paper preflight should be ready without AI: %v", pre)
	}

	code, tr := e.do(http.MethodPost, "/api/traders", tok, map[string]any{
		"name": "Grid Paper", "exchange_id": exID, "strategy_id": strategyID,
	})
	if code != http.StatusOK {
		t.Fatalf("create grid trader without AI: %d %v", code, tr)
	}
	traderID, _ := tr["trader_id"].(string)
	if traderID == "" {
		t.Fatalf("trader id missing: %v", tr)
	}

	code, started := e.do(http.MethodPost, "/api/traders/"+traderID+"/start", tok, map[string]any{})
	if code != http.StatusOK {
		t.Fatalf("start grid paper trader without AI: %d %v", code, started)
	}
	t.Cleanup(func() {
		_, _ = e.do(http.MethodPost, "/api/traders/"+traderID+"/stop", tok, map[string]any{})
	})

	code, risk := e.do(http.MethodGet, "/api/traders/"+traderID+"/grid-risk", tok, nil)
	if code != http.StatusOK {
		t.Fatalf("grid-risk: %d %v", code, risk)
	}
	if _, ok := risk["current_leverage"]; !ok {
		t.Fatalf("grid-risk missing leverage: %v", risk)
	}
}
