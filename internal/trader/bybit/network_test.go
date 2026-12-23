package bybit

import (
	"testing"

	bybit "github.com/bybit-exchange/bybit.go.api"
)

func TestBybitTraderNetBaseURL(t *testing.T) {
	if got := NewBybitTraderNet("k", "s", true).apiBase(); got != bybit.TESTNET {
		t.Fatalf("testnet base=%q want %q", got, bybit.TESTNET)
	}
	if got := NewBybitTraderNet("k", "s", false).apiBase(); got != bybit.MAINNET {
		t.Fatalf("mainnet base=%q want %q", got, bybit.MAINNET)
	}
}
