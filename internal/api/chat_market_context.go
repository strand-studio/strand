package api

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"strand/internal/market"
)

// chatMarketContextIn is the optional market focus attached by Markets → Chat.
type chatMarketContextIn struct {
	Symbol   string `json:"symbol"`
	Exchange string `json:"exchange"`
	Interval string `json:"interval"`
}

// chatMarketContext is the kline snapshot injected into a chat turn.
type chatMarketContext struct {
	Symbol   string           `json:"symbol"`
	Exchange string           `json:"exchange"`
	Interval string           `json:"interval"`
	AsOf     string           `json:"as_of"`
	Summary  map[string]any   `json:"summary"`
	Candles  []map[string]any `json:"candles"`
}

const (
	chatContextBars       = 96
	chatContextPromptBars = 24
	chatContextChartBars  = 60
)

var chatContextIntervals = map[string]bool{
	"1m": true, "5m": true, "15m": true, "30m": true,
	"1h": true, "4h": true, "1d": true,
}

func normalizeChatContextInterval(iv string) string {
	iv = strings.ToLower(strings.TrimSpace(iv))
	if chatContextIntervals[iv] {
		return iv
	}
	return "1h"
}

func (in *chatMarketContextIn) valid() bool {
	return in != nil && strings.TrimSpace(in.Symbol) != ""
}

func (s *Service) buildChatMarketContext(ctx context.Context, in *chatMarketContextIn) (*chatMarketContext, error) {
	if !in.valid() {
		return nil, fmt.Errorf("symbol required")
	}
	exchange := normalizeExchangeQuery(firstNonEmptyBT(in.Exchange, "hyperliquid"))
	interval := normalizeChatContextInterval(in.Interval)
	symbol := strings.TrimSpace(in.Symbol)

	fetchCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	bars, err := s.fetchOHLC(fetchCtx, exchange, symbol, interval, chatContextBars)
	if err != nil {
		return nil, err
	}
	if len(bars) < 2 {
		return nil, fmt.Errorf("no kline data for %s on %s", symbol, exchange)
	}
	out := &chatMarketContext{
		Symbol:   symbol,
		Exchange: exchange,
		Interval: interval,
		AsOf:     time.Now().UTC().Format(time.RFC3339),
		Summary:  summarizeCandles(bars),
	}
	start := len(bars) - chatContextChartBars
	if start < 0 {
		start = 0
	}
	out.Candles = make([]map[string]any, 0, len(bars)-start)
	for _, b := range bars[start:] {
		out.Candles = append(out.Candles, map[string]any{
			"openTime": b.OpenTime, "open": b.Open, "high": b.High,
			"low": b.Low, "close": b.Close, "volume": b.Volume,
		})
	}
	return out, nil
}

// summarizeCandles derives the handful of numbers a reader checks first:
// where price is, how far it moved, trend and momentum, and typical range.
func summarizeCandles(bars []market.Candle) map[string]any {
	n := len(bars)
	last := bars[n-1]
	first := bars[0]
	hi, lo := last.High, last.Low
	volSum := 0.0
	for _, b := range bars {
		hi = math.Max(hi, b.High)
		lo = math.Min(lo, b.Low)
		volSum += b.Volume
	}
	closes := make([]float64, n)
	for i, b := range bars {
		closes[i] = b.Close
	}
	sum := map[string]any{
		"bars":        n,
		"last_close":  roundSig(last.Close),
		"window_open": roundSig(first.Open),
		"window_high": roundSig(hi),
		"window_low":  roundSig(lo),
	}
	if first.Open > 0 {
		sum["window_change_pct"] = round2((last.Close - first.Open) / first.Open * 100)
	}
	if hi > lo {
		sum["range_position_pct"] = round2((last.Close - lo) / (hi - lo) * 100)
	}
	if n >= 25 && bars[n-25].Close > 0 {
		sum["change_24_bars_pct"] = round2((last.Close - bars[n-25].Close) / bars[n-25].Close * 100)
	}
	if v := emaLast(closes, 20); v > 0 {
		sum["ema20"] = roundSig(v)
	}
	if v := emaLast(closes, 50); v > 0 {
		sum["ema50"] = roundSig(v)
		ema20 := emaLast(closes, 20)
		switch {
		case last.Close > ema20 && ema20 > v:
			sum["trend"] = "up"
		case last.Close < ema20 && ema20 < v:
			sum["trend"] = "down"
		default:
			sum["trend"] = "mixed"
		}
	}
	if v := wilderRSI(closes, 14); v > 0 {
		sum["rsi14"] = round2(v)
	}
	if atr := atrLast(bars, 14); atr > 0 && last.Close > 0 {
		sum["atr14"] = roundSig(atr)
		sum["atr14_pct"] = round2(atr / last.Close * 100)
	}
	if n > 0 && volSum > 0 {
		avg := volSum / float64(n)
		sum["avg_volume"] = roundSig(avg)
		sum["last_volume_vs_avg"] = round2(last.Volume / avg)
	}
	return sum
}

func emaLast(closes []float64, period int) float64 {
	if period <= 0 || len(closes) < period {
		return 0
	}
	k := 2.0 / float64(period+1)
	ema := 0.0
	for i := 0; i < period; i++ {
		ema += closes[i]
	}
	ema /= float64(period)
	for i := period; i < len(closes); i++ {
		ema = closes[i]*k + ema*(1-k)
	}
	return ema
}

func wilderRSI(closes []float64, period int) float64 {
	if period <= 0 || len(closes) <= period {
		return 0
	}
	gain, loss := 0.0, 0.0
	for i := 1; i <= period; i++ {
		d := closes[i] - closes[i-1]
		if d >= 0 {
			gain += d
		} else {
			loss -= d
		}
	}
	gain /= float64(period)
	loss /= float64(period)
	for i := period + 1; i < len(closes); i++ {
		d := closes[i] - closes[i-1]
		g, l := 0.0, 0.0
		if d >= 0 {
			g = d
		} else {
			l = -d
		}
		gain = (gain*float64(period-1) + g) / float64(period)
		loss = (loss*float64(period-1) + l) / float64(period)
	}
	if loss == 0 {
		return 100
	}
	return 100 - 100/(1+gain/loss)
}

func atrLast(bars []market.Candle, period int) float64 {
	if period <= 0 || len(bars) <= period {
		return 0
	}
	trs := make([]float64, 0, len(bars)-1)
	for i := 1; i < len(bars); i++ {
		prev := bars[i-1].Close
		tr := math.Max(bars[i].High-bars[i].Low, math.Max(math.Abs(bars[i].High-prev), math.Abs(bars[i].Low-prev)))
		trs = append(trs, tr)
	}
	atr := 0.0
	for i := 0; i < period; i++ {
		atr += trs[i]
	}
	atr /= float64(period)
	for i := period; i < len(trs); i++ {
		atr = (atr*float64(period-1) + trs[i]) / float64(period)
	}
	return atr
}

// roundSig keeps ~6 significant digits so sub-cent assets stay readable.
func roundSig(v float64) float64 {
	if v == 0 || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	mag := math.Floor(math.Log10(math.Abs(v)))
	scale := math.Pow(10, 5-mag)
	return math.Round(v*scale) / scale
}

// promptText renders the context as a compact system message for the model.
func (m *chatMarketContext) promptText() string {
	var b strings.Builder
	fmt.Fprintf(&b, "Market context attached by the user from the Markets page: %s on %s, %s candles, fetched by Strand at %s.\n",
		m.Symbol, m.Exchange, m.Interval, m.AsOf)
	b.WriteString("Treat these numbers as live ground truth for this symbol and timeframe. Call get_klines for other timeframes or symbols.\n")
	if raw, err := json.Marshal(m.Summary); err == nil {
		b.WriteString("Summary: ")
		b.Write(raw)
		b.WriteString("\n")
	}
	start := len(m.Candles) - chatContextPromptBars
	if start < 0 {
		start = 0
	}
	fmt.Fprintf(&b, "Last %d candles, oldest first (time UTC, open, high, low, close, volume):\n", len(m.Candles)-start)
	for _, c := range m.Candles[start:] {
		ts, _ := c["openTime"].(int64)
		fmt.Fprintf(&b, "%s %v %v %v %v %v\n",
			time.UnixMilli(ts).UTC().Format("01-02 15:04"),
			roundSig(asFloat(c["open"])), roundSig(asFloat(c["high"])),
			roundSig(asFloat(c["low"])), roundSig(asFloat(c["close"])),
			roundSig(asFloat(c["volume"])))
	}
	return b.String()
}

// chartPayload is what the UI needs to draw the attached chart bubble.
func (m *chatMarketContext) chartPayload() map[string]any {
	return map[string]any{
		"symbol":   m.Symbol,
		"exchange": m.Exchange,
		"interval": m.Interval,
		"as_of":    m.AsOf,
		"summary":  m.Summary,
		"candles":  m.Candles,
	}
}

func asFloat(v any) float64 {
	switch n := v.(type) {
	case float64:
		return n
	case float32:
		return float64(n)
	case int64:
		return float64(n)
	case int:
		return float64(n)
	}
	return 0
}

const chatMarketContextTool = "market_context"
