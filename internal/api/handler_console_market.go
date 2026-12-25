package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"strand/internal/market"
	"strand/internal/provider/hyperliquid"

	"github.com/gin-gonic/gin"
)

// curatedCEXSymbols is a fallback universe for CEX venues when live exchange-info
// is unavailable. Categories help the Chat / Terminal UIs group markets.
var curatedCEXSymbols = []gin.H{
	{"symbol": "BTCUSDT", "name": "Bitcoin", "category": "crypto", "display": "BTC"},
	{"symbol": "ETHUSDT", "name": "Ethereum", "category": "crypto", "display": "ETH"},
	{"symbol": "SOLUSDT", "name": "Solana", "category": "crypto", "display": "SOL"},
	{"symbol": "BNBUSDT", "name": "BNB", "category": "crypto", "display": "BNB"},
	{"symbol": "XRPUSDT", "name": "XRP", "category": "crypto", "display": "XRP"},
	{"symbol": "DOGEUSDT", "name": "Dogecoin", "category": "crypto", "display": "DOGE"},
	{"symbol": "ADAUSDT", "name": "Cardano", "category": "crypto", "display": "ADA"},
	{"symbol": "AVAXUSDT", "name": "Avalanche", "category": "crypto", "display": "AVAX"},
	{"symbol": "LINKUSDT", "name": "Chainlink", "category": "crypto", "display": "LINK"},
	{"symbol": "DOTUSDT", "name": "Polkadot", "category": "crypto", "display": "DOT"},
	{"symbol": "MATICUSDT", "name": "Polygon", "category": "crypto", "display": "MATIC"},
	{"symbol": "ARBUSDT", "name": "Arbitrum", "category": "crypto", "display": "ARB"},
	{"symbol": "OPUSDT", "name": "Optimism", "category": "crypto", "display": "OP"},
	{"symbol": "SUIUSDT", "name": "Sui", "category": "crypto", "display": "SUI"},
	{"symbol": "APTUSDT", "name": "Aptos", "category": "crypto", "display": "APT"},
	{"symbol": "NEARUSDT", "name": "NEAR", "category": "crypto", "display": "NEAR"},
	{"symbol": "ATOMUSDT", "name": "Cosmos", "category": "crypto", "display": "ATOM"},
	{"symbol": "LTCUSDT", "name": "Litecoin", "category": "crypto", "display": "LTC"},
	{"symbol": "UNIUSDT", "name": "Uniswap", "category": "crypto", "display": "UNI"},
	{"symbol": "AAVEUSDT", "name": "Aave", "category": "crypto", "display": "AAVE"},
}

// parseTestnetQuery reads the optional testnet=true|1 query flag used by Markets.
func parseTestnetQuery(raw string) bool {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "1", "true", "yes":
		return true
	default:
		return false
	}
}

func normalizeExchangeQuery(raw string) string {
	ex := strings.ToLower(strings.TrimSpace(raw))
	switch ex {
	case "", "hyperliquid-xyz", "hl", "hyperliquid_xyz":
		return "hyperliquid"
	case "okx-swap", "okex":
		return "okx"
	default:
		return ex
	}
}

func coinCategory(symbol string) string {
	s := strings.ToUpper(strings.TrimSpace(symbol))
	if strings.HasPrefix(s, "XYZ:") || strings.Contains(s, ":") {
		base := s
		if i := strings.Index(base, ":"); i >= 0 {
			base = base[i+1:]
		}
		return hyperliquid.XYZCategory(base)
	}
	return "crypto"
}

func (s *Service) consoleChains(c *gin.Context) {
	writeJSON(c, http.StatusOK, gin.H{
		"chains": []gin.H{
			{
				"id":          "hyperliquid",
				"name":        "Hyperliquid",
				"kind":        "perp_dex",
				"networks":    []string{"mainnet", "testnet"},
				"assets":      []string{"USDC"},
				"categories":  []string{"crypto", "stock", "forex", "commodity", "index", "pre_ipo"},
				"description": "Native perps plus HIP-3 / XYZ multi-asset markets",
			},
			{
				"id":          "ethereum",
				"name":        "Ethereum",
				"kind":        "evm_l1",
				"networks":    []string{"mainnet"},
				"assets":      []string{"ETH", "USDC"},
				"categories":  []string{"wallet"},
				"description": "Lighter / Aster wallet-based DEX authentication",
			},
			{
				"id":          "binance",
				"name":        "Binance Futures",
				"kind":        "cex",
				"networks":    []string{"mainnet", "testnet"},
				"assets":      []string{"USDT", "USDC"},
				"categories":  []string{"crypto"},
				"description": "USDT-M perpetual futures via API key",
			},
			{
				"id":          "bybit",
				"name":        "Bybit",
				"kind":        "cex",
				"networks":    []string{"mainnet", "testnet"},
				"assets":      []string{"USDT"},
				"categories":  []string{"crypto"},
				"description": "Linear perpetual futures",
			},
			{
				"id":          "okx",
				"name":        "OKX",
				"kind":        "cex",
				"networks":    []string{"mainnet", "testnet"},
				"assets":      []string{"USDT"},
				"categories":  []string{"crypto"},
				"description": "USDT-margined swaps",
			},
			{
				"id":          "gate",
				"name":        "Gate.io",
				"kind":        "cex",
				"networks":    []string{"mainnet"},
				"assets":      []string{"USDT"},
				"categories":  []string{"crypto"},
				"description": "USDT perpetual contracts",
			},
			{
				"id":          "bitget",
				"name":        "Bitget",
				"kind":        "cex",
				"networks":    []string{"mainnet"},
				"assets":      []string{"USDT"},
				"categories":  []string{"crypto"},
				"description": "USDT-M perpetual futures",
			},
			{
				"id":          "lighter",
				"name":        "Lighter",
				"kind":        "perp_dex",
				"networks":    []string{"mainnet"},
				"assets":      []string{"USDC"},
				"categories":  []string{"crypto"},
				"description": "zkLighter perps with EVM wallet auth",
			},
			{
				"id":          "aster",
				"name":        "Aster",
				"kind":        "perp_dex",
				"networks":    []string{"mainnet"},
				"assets":      []string{"USDC"},
				"categories":  []string{"crypto"},
				"description": "Aster DEX via API Pro wallet",
			},
			{
				"id":          "kucoin",
				"name":        "KuCoin",
				"kind":        "cex",
				"networks":    []string{"mainnet"},
				"assets":      []string{"USDT"},
				"categories":  []string{"crypto"},
				"description": "KuCoin futures (passphrase auth)",
			},
		},
		"coins": gin.H{
			"crypto_majors": []string{"BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "LINK", "DOT", "SUI", "ARB", "OP", "APT", "NEAR"},
			"hip3_samples":  []string{"xyz:TSLA", "xyz:NVDA", "xyz:GOLD", "xyz:EUR", "xyz:SPX"},
		},
	})
}

func (s *Service) consoleSymbols(c *gin.Context) {
	exchange := normalizeExchangeQuery(c.DefaultQuery("exchange", "hyperliquid"))
	limit := 500
	if v := c.Query("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			limit = n
		}
	}
	categoryFilter := strings.ToLower(strings.TrimSpace(c.Query("category")))
	testnet := parseTestnetQuery(c.Query("testnet"))

	timeout := 20 * time.Second
	if market.SupportsLiveCEXBoard(exchange) {
		timeout = 35 * time.Second
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
	defer cancel()

	symbols := make([]gin.H, 0)
	switch exchange {
	case "hyperliquid":
		source := "live"
		var warnings []string
		coins, err := hyperliquid.GetProvider().GetAllCoins(ctx)
		if err != nil {
			market.LogCEXBoardError("hyperliquid", err)
			warnings = append(warnings, err.Error())
			source = "unavailable"
		} else {
			xyz, xyzErr := hyperliquid.GetPerpDexCoins(ctx, "xyz")
			if xyzErr == nil {
				coins = append(coins, xyz...)
			} else {
				warnings = append(warnings, xyzErr.Error())
			}
			for _, coin := range coins {
				cat := coinCategory(coin.Symbol)
				if categoryFilter != "" && cat != categoryFilter {
					continue
				}
				symbols = append(symbols, gin.H{
					"symbol":         coin.Symbol,
					"display":        coin.Symbol,
					"name":           coin.Symbol,
					"category":       cat,
					"exchange":       "hyperliquid",
					"volume_24h":     coin.Volume24h,
					"mark_price":     coin.MarkPrice,
					"change_24h_pct": coin.Change24hPct,
					"prev_day_price": coin.PrevDayPrice,
					"maxLeverage":    coin.MaxLeverage,
					"sz_decimals":    coin.SzDecimals,
				})
				if len(symbols) >= limit {
					break
				}
			}
		}
		payload := gin.H{
			"exchange": exchange,
			"symbols":  symbols,
			"count":    len(symbols),
			"source":   source,
		}
		if len(warnings) > 0 {
			payload["warnings"] = warnings
		}
		writeJSON(c, http.StatusOK, payload)
		return
	case "binance", "bybit", "okx", "gate", "bitget", "kucoin":
		source := "live"
		if market.SupportsLiveCEXBoard(exchange) {
			live, liveErr := market.FetchCEXBoardNet(ctx, exchange, limit*2, testnet)
			if liveErr != nil {
				market.LogCEXBoardError(exchange, liveErr)
			} else {
				for _, coin := range live {
					if categoryFilter != "" && coin.Category != categoryFilter {
						continue
					}
					symbols = append(symbols, gin.H{
						"symbol":         coin.Symbol,
						"display":        coin.Display,
						"name":           coin.Name,
						"category":       coin.Category,
						"exchange":       exchange,
						"volume_24h":     coin.Volume24h,
						"mark_price":     coin.MarkPrice,
						"change_24h_pct": coin.Change24hPct,
						"prev_day_price": coin.PrevDayPrice,
					})
					if len(symbols) >= limit {
						break
					}
				}
			}
		}
		if len(symbols) == 0 {
			source = "curated"
			for _, item := range curatedCEXSymbols {
				cat, _ := item["category"].(string)
				if categoryFilter != "" && cat != categoryFilter {
					continue
				}
				row := gin.H{}
				for k, v := range item {
					row[k] = v
				}
				row["exchange"] = exchange
				// OKX uses SWAP style symbols in Frontier / trading clients.
				if exchange == "okx" {
					sym, _ := item["display"].(string)
					if sym == "" {
						sym, _ = item["symbol"].(string)
						sym = strings.TrimSuffix(sym, "USDT")
					}
					row["symbol"] = sym + "-USDT-SWAP"
					row["display"] = sym
				}
				symbols = append(symbols, row)
				if len(symbols) >= limit {
					break
				}
			}
		}
		writeJSON(c, http.StatusOK, gin.H{
			"exchange": exchange,
			"symbols":  symbols,
			"count":    len(symbols),
			"source":   source,
		})
		return
	case "lighter", "aster":
		for _, item := range curatedCEXSymbols {
			cat, _ := item["category"].(string)
			if categoryFilter != "" && cat != categoryFilter {
				continue
			}
			row := gin.H{}
			for k, v := range item {
				row[k] = v
			}
			row["exchange"] = exchange
			symbols = append(symbols, row)
			if len(symbols) >= limit {
				break
			}
		}
		writeJSON(c, http.StatusOK, gin.H{
			"exchange": exchange,
			"symbols":  symbols,
			"count":    len(symbols),
			"source":   "curated",
		})
		return
	default:
		writeJSON(c, http.StatusOK, gin.H{
			"exchange": exchange,
			"symbols":  []any{},
			"count":    0,
			"error":    "unsupported exchange",
		})
		return
	}

	writeJSON(c, http.StatusOK, gin.H{
		"exchange": exchange,
		"symbols":  symbols,
		"count":    len(symbols),
		"source":   "live",
	})
}

func (s *Service) consoleKlines(c *gin.Context) {
	symbol := strings.TrimSpace(c.Query("symbol"))
	if symbol == "" {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "symbol required"})
		return
	}
	interval := c.DefaultQuery("interval", "1h")
	exchange := normalizeExchangeQuery(c.DefaultQuery("exchange", "hyperliquid"))
	testnet := parseTestnetQuery(c.Query("testnet"))
	limit := 100
	if v := c.Query("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 1000 {
			limit = n
		}
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 25*time.Second)
	defer cancel()

	var out []gin.H
	switch exchange {
	case "hyperliquid", "lighter", "aster":
		client := hyperliquid.NewClient()
		hlInterval := hyperliquid.MapTimeframe(interval)
		candles, err := client.GetCandles(ctx, symbol, hlInterval, limit)
		if err != nil {
			market.LogCEXBoardError(exchange+" klines", err)
			writeJSON(c, http.StatusOK, []any{})
			return
		}
		out = make([]gin.H, 0, len(candles))
		for _, candle := range candles {
			open, _ := strconv.ParseFloat(candle.Open, 64)
			high, _ := strconv.ParseFloat(candle.High, 64)
			low, _ := strconv.ParseFloat(candle.Low, 64)
			closePx, _ := strconv.ParseFloat(candle.Close, 64)
			vol, _ := strconv.ParseFloat(candle.Volume, 64)
			out = append(out, gin.H{
				"openTime":  candle.OpenTime,
				"open":      open,
				"high":      high,
				"low":       low,
				"close":     closePx,
				"volume":    vol,
				"closeTime": candle.CloseTime,
			})
		}
	case "binance", "bybit", "okx", "gate", "bitget", "kucoin":
		candles, err := market.FetchCEXKlinesNet(ctx, exchange, symbol, interval, limit, testnet)
		if err != nil {
			market.LogCEXBoardError(exchange+" klines", err)
			writeJSON(c, http.StatusOK, []any{})
			return
		}
		out = make([]gin.H, 0, len(candles))
		for _, k := range candles {
			out = append(out, gin.H{
				"openTime":  k.OpenTime,
				"open":      k.Open,
				"high":      k.High,
				"low":       k.Low,
				"close":     k.Close,
				"volume":    k.Volume,
				"closeTime": k.CloseTime,
			})
		}
	default:
		writeJSON(c, http.StatusOK, []any{})
		return
	}
	writeJSON(c, http.StatusOK, out)
}

func (s *Service) consoleDepth(c *gin.Context) {
	symbol := strings.TrimSpace(c.Query("symbol"))
	if symbol == "" {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "symbol required"})
		return
	}
	exchange := normalizeExchangeQuery(c.DefaultQuery("exchange", "hyperliquid"))
	testnet := parseTestnetQuery(c.Query("testnet"))
	limit := 20
	if v := c.Query("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 50 {
			limit = n
		}
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()

	bids := make([][]string, 0, limit)
	asks := make([][]string, 0, limit)
	switch exchange {
	case "hyperliquid", "lighter", "aster":
		client := hyperliquid.NewClient()
		if testnet && exchange == "hyperliquid" {
			client = hyperliquid.NewTestnetClient()
		}
		rawBids, rawAsks, err := client.GetL2Book(ctx, symbol)
		if err != nil {
			market.LogCEXBoardError(exchange+" depth", err)
			writeJSON(c, http.StatusOK, gin.H{
				"exchange": exchange,
				"symbol":   symbol,
				"bids":     []any{},
				"asks":     []any{},
				"source":   "unavailable",
			})
			return
		}
		for i, level := range rawBids {
			if i >= limit {
				break
			}
			bids = append(bids, []string{level.Px, level.Sz})
		}
		for i, level := range rawAsks {
			if i >= limit {
				break
			}
			asks = append(asks, []string{level.Px, level.Sz})
		}
	case "binance", "bybit", "okx", "gate", "bitget":
		book, err := market.FetchCEXDepth(ctx, exchange, symbol, limit, testnet)
		if err != nil && testnet {
			// Public books stay useful when a venue testnet is slow; fall back to mainnet quotes.
			book, err = market.FetchCEXDepth(ctx, exchange, symbol, limit, false)
		}
		if err != nil {
			market.LogCEXBoardError(exchange+" depth", err)
			writeJSON(c, http.StatusOK, gin.H{
				"exchange": exchange,
				"symbol":   symbol,
				"bids":     []any{},
				"asks":     []any{},
				"source":   "unavailable",
			})
			return
		}
		for _, row := range book.Bids {
			bids = append(bids, []string{row[0], row[1]})
		}
		for _, row := range book.Asks {
			asks = append(asks, []string{row[0], row[1]})
		}
	default:
		writeJSON(c, http.StatusOK, gin.H{
			"exchange": exchange,
			"symbol":   symbol,
			"bids":     []any{},
			"asks":     []any{},
			"source":   "unsupported",
		})
		return
	}
	writeJSON(c, http.StatusOK, gin.H{
		"exchange": exchange,
		"symbol":   symbol,
		"bids":     bids,
		"asks":     asks,
		"source":   "live",
	})
}

// decodeJSONObject is a tiny helper for chat tool tests / handlers.
func decodeJSONObject(raw string) map[string]any {
	out := map[string]any{}
	_ = json.Unmarshal([]byte(raw), &out)
	return out
}
