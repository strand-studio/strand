package market

import "testing"

func TestBinanceKlineHosts(t *testing.T) {
	main := binanceKlineHosts(false)
	if len(main) != 2 || main[0] != "https://fapi.binance.com" {
		t.Fatalf("mainnet hosts = %v", main)
	}
	test := binanceKlineHosts(true)
	if len(test) != 1 || test[0] != "https://testnet.binancefuture.com" {
		t.Fatalf("testnet hosts = %v", test)
	}
}

func TestBinancePublicRESTHost(t *testing.T) {
	if got := binancePublicRESTHost(false); got != "https://fapi.binance.com" {
		t.Fatalf("mainnet host = %s", got)
	}
	if got := binancePublicRESTHost(true); got != "https://testnet.binancefuture.com" {
		t.Fatalf("testnet host = %s", got)
	}
	if feedUsesBinancePublicREST(Feed{Exchange: "bybit", Testnet: true}) {
		t.Fatal("bybit testnet must not read Binance open interest")
	}
	if !feedUsesBinancePublicREST(Feed{Exchange: "binance", Testnet: true}) {
		t.Fatal("binance testnet should read Binance testnet open interest")
	}
}

func TestFeedVenue(t *testing.T) {
	if (Feed{Exchange: " Binance "}).venue() != "binance" {
		t.Fatal("venue should normalize")
	}
	if (Feed{}).venue() != "" {
		t.Fatal("empty feed stays empty")
	}
}
