package store

import (
	"path/filepath"
	"testing"
	"time"
)

func TestLatestCloseAction(t *testing.T) {
	st, err := New(filepath.Join(t.TempDir(), "decisions.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	ds := st.Decision()
	base := time.Now().UTC().Add(-time.Hour)
	records := []*DecisionRecord{
		{TraderID: "t1", CycleNumber: 1, Timestamp: base, Decisions: []DecisionAction{
			{Action: "close_long", Symbol: "BTCUSDT", Reasoning: "older exit", Success: true},
		}},
		{TraderID: "t1", CycleNumber: 2, Timestamp: base.Add(time.Minute), Decisions: []DecisionAction{
			{Action: "open_long", Symbol: "ETHUSDT", Success: true},
			{Action: "close_short", Symbol: "SOLUSDT", Reasoning: "failed exit", Success: false},
		}},
		{TraderID: "t1", CycleNumber: 3, Timestamp: base.Add(2 * time.Minute), Decisions: []DecisionAction{
			{Action: "hold", Symbol: "BTCUSDT", Success: true},
		}},
		{TraderID: "t2", CycleNumber: 1, Timestamp: base.Add(3 * time.Minute), Decisions: []DecisionAction{
			{Action: "close_short", Symbol: "XRPUSDT", Reasoning: "other trader", Success: true},
		}},
	}
	for _, r := range records {
		if err := ds.LogDecision(r); err != nil {
			t.Fatalf("log decision: %v", err)
		}
	}

	act, err := ds.LatestCloseAction("t1", 50)
	if err != nil || act == nil {
		t.Fatalf("expected close action, got %v / %v", act, err)
	}
	if act.Symbol != "BTCUSDT" || act.Reasoning != "older exit" || act.Timestamp.IsZero() {
		t.Fatalf("unexpected close action: %#v", act)
	}

	if act, err := ds.LatestCloseAction("nobody", 50); err != nil || act != nil {
		t.Fatalf("expected nil for unknown trader, got %v / %v", act, err)
	}
}
