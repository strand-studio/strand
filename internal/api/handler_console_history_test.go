package api

import (
	"testing"
	"time"

	"strand/internal/store"
)

func TestEquityPointsDropDuplicateSnapshots(t *testing.T) {
	base := time.Date(2026, 12, 25, 14, 0, 0, 0, time.UTC)
	snaps := []*store.EquitySnapshot{
		{Timestamp: base, TotalEquity: 5000, PositionCount: 0},
		{Timestamp: base.Add(20 * time.Millisecond), TotalEquity: 5000, PositionCount: 0},
		{Timestamp: base.Add(15 * time.Minute), TotalEquity: 4922, PositionCount: 1},
	}
	points := equityPointsFromSnapshots(snaps, 5000)
	if len(points) != 2 {
		t.Fatalf("points = %d, want 2", len(points))
	}
	if points[0]["cycle_number"] != 1 || points[1]["cycle_number"] != 2 {
		t.Fatalf("cycle numbers: %v %v", points[0]["cycle_number"], points[1]["cycle_number"])
	}
	if points[1]["total_equity"] != 4922.0 {
		t.Fatalf("second equity: %v", points[1]["total_equity"])
	}
}
