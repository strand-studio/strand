package market

import (
	"context"
	"fmt"
	"strconv"
	"strings"
)

// DepthBook is a public perpetual order book snapshot.
type DepthBook struct {
	Bids [][2]string
	Asks [][2]string
}

// FetchCEXDepth loads a public perpetual order book for supported CEX venues.
func FetchCEXDepth(ctx context.Context, exchange, symbol string, limit int, testnet bool) (*DepthBook, error) {
	exchange = strings.ToLower(strings.TrimSpace(exchange))
	symbol = CEXVenueSymbol(exchange, symbol)
	if symbol == "" {
		return nil, fmt.Errorf("symbol required")
	}
	if limit <= 0 {
		limit = 20
	}
	if limit > 50 {
		limit = 50
	}
	switch exchange {
	case "binance":
		return fetchBinanceDepth(ctx, symbol, limit, testnet)
	case "bybit":
		return fetchBybitDepth(ctx, symbol, limit, testnet)
	case "okx":
		return fetchOKXDepth(ctx, symbol, limit)
	case "bitget":
		return fetchBitgetDepth(ctx, symbol, limit)
	case "gate":
		return fetchGateDepth(ctx, symbol, limit)
	default:
		return nil, fmt.Errorf("depth unsupported for exchange %s", exchange)
	}
}

func clipLevels(rows [][2]string, limit int) [][2]string {
	if len(rows) > limit {
		return rows[:limit]
	}
	return rows
}

func fetchBinanceDepth(ctx context.Context, symbol string, limit int, testnet bool) (*DepthBook, error) {
	binanceLimit := 20
	if limit > 20 {
		binanceLimit = 50
	}
	urls := make([]string, 0, 2)
	for _, host := range binanceKlineHosts(testnet) {
		urls = append(urls, fmt.Sprintf("%s/fapi/v1/depth?symbol=%s&limit=%d", host, symbol, binanceLimit))
	}
	var raw struct {
		Bids [][]string `json:"bids"`
		Asks [][]string `json:"asks"`
	}
	if err := getBoardJSONFirst(ctx, urls, &raw); err != nil {
		return nil, err
	}
	return &DepthBook{Bids: clipLevels(pairs(raw.Bids), limit), Asks: clipLevels(pairs(raw.Asks), limit)}, nil
}

func fetchBybitDepth(ctx context.Context, symbol string, limit int, testnet bool) (*DepthBook, error) {
	host := "https://api.bybit.com"
	if testnet {
		host = "https://api-testnet.bybit.com"
	}
	url := fmt.Sprintf("%s/v5/market/orderbook?category=linear&symbol=%s&limit=%d", host, symbol, limit)
	urls := []string{url}
	if !testnet {
		urls = append(urls, strings.Replace(url, "api.bybit.com", "api.bytick.com", 1))
	}
	var raw struct {
		RetCode int    `json:"retCode"`
		RetMsg  string `json:"retMsg"`
		Result  struct {
			B [][]string `json:"b"`
			A [][]string `json:"a"`
		} `json:"result"`
	}
	if err := getBoardJSONFirst(ctx, urls, &raw); err != nil {
		return nil, err
	}
	if raw.RetCode != 0 {
		return nil, fmt.Errorf("bybit: %s", raw.RetMsg)
	}
	return &DepthBook{Bids: clipLevels(pairs(raw.Result.B), limit), Asks: clipLevels(pairs(raw.Result.A), limit)}, nil
}

func fetchOKXDepth(ctx context.Context, symbol string, limit int) (*DepthBook, error) {
	url := fmt.Sprintf("https://www.okx.com/api/v5/market/books?instId=%s&sz=%d", symbol, limit)
	var raw struct {
		Code string `json:"code"`
		Msg  string `json:"msg"`
		Data []struct {
			Bids [][]string `json:"bids"`
			Asks [][]string `json:"asks"`
		} `json:"data"`
	}
	if err := getBoardJSON(ctx, url, &raw); err != nil {
		return nil, err
	}
	if raw.Code != "" && raw.Code != "0" {
		return nil, fmt.Errorf("okx: %s", raw.Msg)
	}
	if len(raw.Data) == 0 {
		return nil, fmt.Errorf("okx returned no book")
	}
	return &DepthBook{Bids: clipLevels(pairs(raw.Data[0].Bids), limit), Asks: clipLevels(pairs(raw.Data[0].Asks), limit)}, nil
}

func fetchBitgetDepth(ctx context.Context, symbol string, limit int) (*DepthBook, error) {
	url := fmt.Sprintf(
		"https://api.bitget.com/api/v2/mix/market/merge-depth?symbol=%s&productType=USDT-FUTURES&limit=%d",
		symbol, limit,
	)
	var raw struct {
		Code string `json:"code"`
		Msg  string `json:"msg"`
		Data struct {
			Bids [][]any `json:"bids"`
			Asks [][]any `json:"asks"`
		} `json:"data"`
	}
	if err := getBoardJSON(ctx, url, &raw); err != nil {
		return nil, err
	}
	if raw.Code != "" && raw.Code != "00000" && raw.Code != "0" {
		return nil, fmt.Errorf("bitget: %s", raw.Msg)
	}
	return &DepthBook{Bids: clipLevels(anyPairs(raw.Data.Bids), limit), Asks: clipLevels(anyPairs(raw.Data.Asks), limit)}, nil
}

func fetchGateDepth(ctx context.Context, symbol string, limit int) (*DepthBook, error) {
	url := fmt.Sprintf("https://api.gateio.ws/api/v4/futures/usdt/order_book?contract=%s&limit=%d", symbol, limit)
	var raw struct {
		Bids []struct {
			P string `json:"p"`
			S any    `json:"s"`
		} `json:"bids"`
		Asks []struct {
			P string `json:"p"`
			S any    `json:"s"`
		} `json:"asks"`
	}
	if err := getBoardJSON(ctx, url, &raw); err != nil {
		return nil, err
	}
	bids := make([][2]string, 0, len(raw.Bids))
	for _, row := range raw.Bids {
		bids = append(bids, [2]string{row.P, stringifyAny(row.S)})
	}
	asks := make([][2]string, 0, len(raw.Asks))
	for _, row := range raw.Asks {
		asks = append(asks, [2]string{row.P, stringifyAny(row.S)})
	}
	return &DepthBook{Bids: clipLevels(bids, limit), Asks: clipLevels(asks, limit)}, nil
}

func pairs(rows [][]string) [][2]string {
	out := make([][2]string, 0, len(rows))
	for _, row := range rows {
		if len(row) < 2 {
			continue
		}
		out = append(out, [2]string{row[0], row[1]})
	}
	return out
}

func anyPairs(rows [][]any) [][2]string {
	out := make([][2]string, 0, len(rows))
	for _, row := range rows {
		if len(row) < 2 {
			continue
		}
		out = append(out, [2]string{stringifyAny(row[0]), stringifyAny(row[1])})
	}
	return out
}

func stringifyAny(v any) string {
	switch n := v.(type) {
	case string:
		return n
	case float64:
		return strconv.FormatFloat(n, 'f', -1, 64)
	default:
		return fmt.Sprint(v)
	}
}
