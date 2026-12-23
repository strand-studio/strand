package api

import (
	"testing"

	"strand/internal/market"
)

func TestPickReplayInterval(t *testing.T) {
	hour := int64(3600_000)
	if iv, _ := pickReplayInterval(2*hour, 3*hour); iv != "5m" {
		t.Fatalf("2h hold → %s", iv)
	}
	if iv, _ := pickReplayInterval(30*hour, 40*hour); iv != "15m" {
		t.Fatalf("30h hold → %s", iv)
	}
	// Short hold long ago: fetch window forces a coarser interval.
	if iv, _ := pickReplayInterval(2*hour, 30*24*hour); iv != "1h" {
		t.Fatalf("old trade → %s", iv)
	}
}

func TestExcursionsLongAndShort(t *testing.T) {
	bars := []market.Candle{
		{OpenTime: 0, High: 101, Low: 99},
		{OpenTime: 60_000, High: 105, Low: 100},
		{OpenTime: 120_000, High: 103, Low: 96},
		{OpenTime: 180_000, High: 120, Low: 80}, // after exit, ignored
	}
	mfe, mae, mfeAt, maeAt := excursions(bars, "long", 100, 0, 150_000, 60_000)
	if mfe != 5 || mae != -4 || mfeAt != 60_000 || maeAt != 120_000 {
		t.Fatalf("long: mfe=%v mae=%v at %d/%d", mfe, mae, mfeAt, maeAt)
	}
	mfe, mae, _, _ = excursions(bars, "SHORT", 100, 0, 150_000, 60_000)
	if mfe != 4 || mae != -5 {
		t.Fatalf("short: mfe=%v mae=%v", mfe, mae)
	}
}

func TestReplayBase(t *testing.T) {
	for in, want := range map[string]string{
		"BTCUSDT": "BTC", "xyz:TSLA": "TSLA", "ETH-USDT-SWAP": "ETH", "SOL_USDT": "SOL", "BTC": "BTC",
	} {
		if got := replayBase(in); got != want {
			t.Fatalf("replayBase(%s)=%s want %s", in, got, want)
		}
	}
}
