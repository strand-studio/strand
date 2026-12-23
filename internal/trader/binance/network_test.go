package binance

import (
	"testing"

	"github.com/adshao/go-binance/v2/futures"
)

func TestExecutionTraderNetBaseURL(t *testing.T) {
	if got := NewExecutionTraderNet("k", "s", "u", true).client.BaseURL; got != futures.BaseApiTestnetUrl {
		t.Fatalf("testnet BaseURL=%q want %q", got, futures.BaseApiTestnetUrl)
	}
	if got := NewExecutionTraderNet("k", "s", "u", false).client.BaseURL; got != futures.BaseApiMainUrl {
		t.Fatalf("mainnet BaseURL=%q want %q", got, futures.BaseApiMainUrl)
	}
}
