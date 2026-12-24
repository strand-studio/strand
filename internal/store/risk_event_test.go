package store

import (
	"path/filepath"
	"testing"
	"time"
)

func TestRiskEventStoreRecordAndList(t *testing.T) {
	st, err := New(filepath.Join(t.TempDir(), "risk.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	re := st.RiskEvents()
	base := time.Now().UTC().Add(-time.Hour)
	events := []*RiskEvent{
		{UserID: "u1", TraderID: "t1", StrategyID: "s1", Kind: RiskEventHardGate, Reason: "daily loss", CreatedAt: base},
		{UserID: "u1", TraderID: "t1", StrategyID: "s1", Kind: RiskEventResume, Reason: "resumed", CreatedAt: base.Add(time.Minute)},
		{UserID: "u1", TraderID: "t2", StrategyID: "s2", Kind: RiskEventSafeMode, CreatedAt: base.Add(2 * time.Minute)},
		{UserID: "u2", TraderID: "t9", StrategyID: "s1", Kind: RiskEventHardGate, CreatedAt: base},
		{UserID: "u1", TraderID: "", Kind: RiskEventHardGate}, // ignored
	}
	for _, ev := range events {
		if err := re.Record(ev); err != nil {
			t.Fatalf("record: %v", err)
		}
	}

	all, err := re.List("u1", RiskEventFilter{})
	if err != nil || len(all) != 3 {
		t.Fatalf("list all: %d %v", len(all), err)
	}
	if all[0].Kind != RiskEventSafeMode {
		t.Fatalf("expected newest first, got %s", all[0].Kind)
	}

	byStrategy, _ := re.List("u1", RiskEventFilter{StrategyID: "s1"})
	if len(byStrategy) != 2 {
		t.Fatalf("strategy filter: %d", len(byStrategy))
	}
	mixed, _ := re.List("u1", RiskEventFilter{StrategyID: "s1", TraderIDs: []string{"t2"}})
	if len(mixed) != 3 {
		t.Fatalf("strategy or trader filter: %d", len(mixed))
	}
	limited, _ := re.List("u1", RiskEventFilter{Limit: 1})
	if len(limited) != 1 {
		t.Fatalf("limit: %d", len(limited))
	}
	other, _ := re.List("u2", RiskEventFilter{})
	if len(other) != 1 {
		t.Fatalf("user isolation: %d", len(other))
	}
}
