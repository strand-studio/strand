package kernel

import (
	"strand/internal/store"
	"testing"
)

func TestGetRuleGridDecisionsPlacesMakerSideOrders(t *testing.T) {
	ctx := &GridContext{
		Symbol:          "BTCUSDT",
		CurrentPrice:    100,
		GridCount:       5,
		TotalInvestment: 1000,
		Leverage:        1,
		Levels: []GridLevelInfo{
			{Index: 0, Price: 90, State: "empty", Side: "buy", AllocatedUSD: 200},
			{Index: 1, Price: 95, State: "empty", Side: "buy", AllocatedUSD: 200},
			{Index: 2, Price: 100, State: "empty", Side: "buy", AllocatedUSD: 200},
			{Index: 3, Price: 105, State: "empty", Side: "sell", AllocatedUSD: 200},
			{Index: 4, Price: 110, State: "empty", Side: "sell", AllocatedUSD: 200},
		},
	}
	decision := GetRuleGridDecisions(ctx, &store.GridStrategyConfig{Symbol: "BTCUSDT", GridCount: 5, TotalInvestment: 1000, Leverage: 1})
	if len(decision.Decisions) != 4 {
		t.Fatalf("expected 4 orders, got %d: %+v", len(decision.Decisions), decision.Decisions)
	}
	got := map[string]int{}
	for _, d := range decision.Decisions {
		got[d.Action]++
		if d.Quantity <= 0 {
			t.Fatalf("quantity must be positive: %+v", d)
		}
		if d.Price == 100 {
			t.Fatalf("should skip the level sitting on the mark: %+v", d)
		}
	}
	if got["place_buy_limit"] != 2 || got["place_sell_limit"] != 2 {
		t.Fatalf("unexpected actions: %+v", got)
	}
}

func TestGetRuleGridDecisionsHoldsWhenLevelsAreBusy(t *testing.T) {
	ctx := &GridContext{
		Symbol:       "ETHUSDT",
		CurrentPrice: 100,
		Levels: []GridLevelInfo{
			{Index: 0, Price: 95, State: "pending", Side: "buy"},
			{Index: 1, Price: 105, State: "pending", Side: "sell"},
		},
	}
	decision := GetRuleGridDecisions(ctx, nil)
	if len(decision.Decisions) != 1 || decision.Decisions[0].Action != "hold" {
		t.Fatalf("expected hold, got %+v", decision.Decisions)
	}
}

func TestGetRuleGridDecisionsPlacesOppositeAfterFill(t *testing.T) {
	ctx := &GridContext{
		Symbol:          "BTCUSDT",
		CurrentPrice:    100,
		GridCount:       3,
		TotalInvestment: 900,
		Leverage:        2,
		Levels: []GridLevelInfo{
			{Index: 0, Price: 90, State: "filled", Side: "buy", PositionSize: 0.2, AllocatedUSD: 300},
			{Index: 1, Price: 105, State: "empty", Side: "sell", AllocatedUSD: 300},
			{Index: 2, Price: 110, State: "empty", Side: "sell", AllocatedUSD: 300},
		},
	}
	decision := GetRuleGridDecisions(ctx, &store.GridStrategyConfig{Symbol: "BTCUSDT", GridCount: 3, TotalInvestment: 900, Leverage: 2})
	var sell *Decision
	for i := range decision.Decisions {
		if decision.Decisions[i].Action == "place_sell_limit" && decision.Decisions[i].Price == 105 {
			sell = &decision.Decisions[i]
		}
	}
	if sell == nil {
		t.Fatalf("expected sell on next level after fill, got %+v", decision.Decisions)
	}
	if sell.Quantity != 0.2 {
		t.Fatalf("expected filled quantity 0.2, got %f", sell.Quantity)
	}
}
