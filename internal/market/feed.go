package market

import (
	"context"
	"fmt"
	"strings"
	"time"

	"strand/internal/provider/hyperliquid"
)

// Feed selects which public market a caller should read.
// Empty Exchange keeps the historical CoinAnk / Hyperliquid-mainnet path
// used by Markets and Chat. Autopilot sets Exchange and Testnet so candles
// match the account that will actually fill the order.
type Feed struct {
	Exchange string
	Testnet  bool
}

func (f Feed) venue() string {
	return strings.ToLower(strings.TrimSpace(f.Exchange))
}

func candlesToKlines(bars []Candle) []Kline {
	out := make([]Kline, 0, len(bars))
	for _, b := range bars {
		out = append(out, Kline{
			OpenTime:  b.OpenTime,
			Open:      b.Open,
			High:      b.High,
			Low:       b.Low,
			Close:     b.Close,
			Volume:    b.Volume,
			CloseTime: b.CloseTime,
		})
	}
	return out
}

func fetchKlinesFeed(symbol, interval string, limit int, feed Feed) ([]Kline, error) {
	venue := feed.venue()
	if venue == "" {
		if IsXyzDexAsset(symbol) {
			return getKlinesFromHyperliquidNet(symbol, interval, limit, feed.Testnet)
		}
		return getKlinesFromCoinAnk(symbol, interval, "binance", limit)
	}
	if IsXyzDexAsset(symbol) || venue == "hyperliquid" {
		return getKlinesFromHyperliquidNet(symbol, interval, limit, feed.Testnet)
	}
	switch venue {
	case "binance", "bybit", "okx", "gate", "bitget", "kucoin":
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		bars, err := FetchCEXKlinesNet(ctx, venue, symbol, interval, limit, feed.Testnet)
		if err != nil {
			return nil, err
		}
		return candlesToKlines(bars), nil
	default:
		return getKlinesFromCoinAnk(symbol, interval, venue, limit)
	}
}

// GetWithTimeframesFeed is GetWithTimeframes on a specific venue / network.
func GetWithTimeframesFeed(symbol string, timeframes []string, primaryTimeframe string, count int, feed Feed) (*Data, error) {
	if feed.venue() == "" && !feed.Testnet {
		return GetWithTimeframes(symbol, timeframes, primaryTimeframe, count)
	}
	symbol = Normalize(symbol)
	if len(timeframes) == 0 {
		return nil, fmt.Errorf("at least one timeframe is required")
	}
	if primaryTimeframe == "" {
		primaryTimeframe = timeframes[0]
	}
	hasPrimary := false
	for _, tf := range timeframes {
		if tf == primaryTimeframe {
			hasPrimary = true
			break
		}
	}
	if !hasPrimary {
		timeframes = append([]string{primaryTimeframe}, timeframes...)
	}

	timeframeData := make(map[string]*TimeframeSeriesData)
	var primaryKlines []Kline
	for _, tf := range timeframes {
		klines, err := fetchKlinesFeed(symbol, tf, 200, feed)
		if err != nil {
			continue
		}
		if len(klines) == 0 {
			continue
		}
		if tf == primaryTimeframe {
			primaryKlines = klines
		}
		timeframeData[tf] = calculateTimeframeSeries(klines, tf, count)
	}
	if len(primaryKlines) == 0 {
		return nil, fmt.Errorf("Primary timeframe %s K-line data is empty", primaryTimeframe)
	}
	if isStaleData(primaryKlines, symbol) {
		return nil, fmt.Errorf("%s data is stale, possible cache failure", symbol)
	}
	return buildDataFromPrimary(symbol, primaryKlines, timeframeData, primaryTimeframe, feed), nil
}

// GetWithExchangeFeed is GetWithExchange on a specific venue / network.
func GetWithExchangeFeed(symbol, exchange string, testnet bool) (*Data, error) {
	return getWithExchangeFeed(symbol, Feed{Exchange: exchange, Testnet: testnet})
}

func getWithExchangeFeed(symbol string, feed Feed) (*Data, error) {
	symbol = Normalize(symbol)
	shortTF := "3m"
	if IsXyzDexAsset(symbol) || feed.venue() == "hyperliquid" {
		shortTF = "5m"
	}
	klinesShort, err := fetchKlinesFeed(symbol, shortTF, 100, feed)
	if err != nil {
		return nil, fmt.Errorf("Failed to get %s K-line: %v", shortTF, err)
	}
	if len(klinesShort) == 0 {
		return nil, fmt.Errorf("%s K-line data is empty", shortTF)
	}
	if isStaleData(klinesShort, symbol) {
		return nil, fmt.Errorf("%s data is stale, possible cache failure", symbol)
	}
	klines4h, err := fetchKlinesFeed(symbol, "4h", 100, feed)
	if err != nil {
		return nil, fmt.Errorf("Failed to get 4-hour K-line: %v", err)
	}
	if len(klines4h) == 0 {
		return nil, fmt.Errorf("4-hour K-line data is empty")
	}
	return assembleExchangeData(symbol, klinesShort, klines4h, feed), nil
}

func getKlinesFromHyperliquidNet(symbol, interval string, limit int, testnet bool) ([]Kline, error) {
	if !testnet {
		return getKlinesFromHyperliquid(symbol, interval, limit)
	}
	hlInterval := hyperliquid.MapTimeframe(interval)
	client := hyperliquid.NewTestnetClient()
	ctx := context.Background()
	candles, err := client.GetCandles(ctx, symbol, hlInterval, limit)
	if err != nil {
		return nil, fmt.Errorf("Hyperliquid API error: %w", err)
	}
	return hlCandlesToKlines(candles), nil
}
