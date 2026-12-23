package api

import (
	"context"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"strand/internal/market"
	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

var replayIntervals = []struct {
	name string
	ms   int64
}{
	{"5m", 5 * 60_000},
	{"15m", 15 * 60_000},
	{"1h", 60 * 60_000},
	{"4h", 4 * 60 * 60_000},
	{"1d", 24 * 60 * 60_000},
}

// pickReplayInterval aims for ~40–160 candles across the hold while keeping
// the fetch (window start → now) within the venue's 1000-bar limit.
func pickReplayInterval(holdMs, sinceStartMs int64) (string, int64) {
	for _, iv := range replayIntervals {
		if holdMs/iv.ms > 160 {
			continue
		}
		if sinceStartMs/iv.ms+2 > 1000 {
			continue
		}
		return iv.name, iv.ms
	}
	last := replayIntervals[len(replayIntervals)-1]
	return last.name, last.ms
}

// excursions returns max favorable / adverse move in % of entry while held.
func excursions(bars []market.Candle, side string, entry float64, from, to int64, ivMs int64) (mfe, mae float64, mfeAt, maeAt int64) {
	if entry <= 0 {
		return
	}
	long := !strings.EqualFold(side, "short") && !strings.EqualFold(side, "sell")
	for _, b := range bars {
		if b.OpenTime+ivMs <= from || b.OpenTime > to {
			continue
		}
		up := (b.High - entry) / entry * 100
		dn := (b.Low - entry) / entry * 100
		fav, adv := up, dn
		if !long {
			fav, adv = -dn, -up
		}
		if fav > mfe {
			mfe, mfeAt = fav, b.OpenTime
		}
		if adv < mae {
			mae, maeAt = adv, b.OpenTime
		}
	}
	return round2(mfe), round2(mae), mfeAt, maeAt
}

func decisionTouches(rec *store.DecisionRecord, base string) bool {
	for _, a := range rec.Decisions {
		if replayBase(a.Symbol) == base {
			return true
		}
	}
	for _, p := range rec.Positions {
		if replayBase(p.Symbol) == base {
			return true
		}
	}
	return false
}

func replayBase(sym string) string {
	s := strings.ToUpper(strings.TrimSpace(sym))
	s = strings.TrimPrefix(s, "XYZ:")
	for _, q := range []string{"-USDT-SWAP", "_USDT", "USDTM", "USDT", "USDC", "USD"} {
		if strings.HasSuffix(s, q) && len(s) > len(q) {
			return strings.TrimSuffix(s, q)
		}
	}
	return s
}

func (s *Service) consolePositionReplay(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	traderID := s.resolveOwnedTraderID(c)
	if traderID == "" {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found"})
		return
	}
	posID, err := strconv.ParseInt(strings.TrimSpace(c.Query("position_id")), 10, 64)
	if err != nil || posID <= 0 {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "position_id required"})
		return
	}
	pos, err := st.Position().GetTraderPosition(traderID, posID)
	if err != nil || pos == nil {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "position not found"})
		return
	}

	now := time.Now().UnixMilli()
	entry := pos.EntryTime
	exit := pos.ExitTime
	if exit <= 0 || exit < entry {
		exit = now
	}
	hold := exit - entry
	if hold < 60_000 {
		hold = 60_000
	}
	pad := hold / 4
	from := entry - pad
	interval, ivMs := pickReplayInterval(hold, now-from)
	if minPad := 8 * ivMs; pad < minPad {
		pad = minPad
		from = entry - pad
	}
	to := exit + pad
	if to > now {
		to = now
	}

	exchange := normalizeExchangeQuery(firstNonEmptyBT(strings.ToLower(pos.ExchangeType), "hyperliquid"))
	symbol := backtestSymbolFor(exchange, pos.Symbol)
	limit := int((now-from)/ivMs) + 2
	if limit > 1000 {
		limit = 1000
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	candles := make([]gin.H, 0)
	klineErr := ""
	var mfe, mae float64
	var mfeAt, maeAt int64
	if bars, ferr := s.fetchOHLC(ctx, exchange, symbol, interval, limit); ferr != nil {
		klineErr = ferr.Error()
	} else {
		window := make([]market.Candle, 0, len(bars))
		for _, b := range bars {
			if b.OpenTime+ivMs < from || b.OpenTime > to {
				continue
			}
			window = append(window, b)
			candles = append(candles, gin.H{
				"time": b.OpenTime, "open": b.Open, "high": b.High,
				"low": b.Low, "close": b.Close, "volume": b.Volume,
			})
		}
		mfe, mae, mfeAt, maeAt = excursions(window, pos.Side, pos.EntryPrice, entry, exit, ivMs)
	}

	// Cycles around the hold: one scan before entry through one after exit.
	scan := 15 * time.Minute
	if tr, terr := st.Trader().GetByID(traderID); terr == nil && tr != nil && tr.ScanIntervalMinutes > 0 {
		scan = time.Duration(tr.ScanIntervalMinutes) * time.Minute
	}
	decStart := time.UnixMilli(entry).Add(-scan - 2*time.Minute)
	decEnd := time.UnixMilli(exit).Add(scan + 2*time.Minute)
	records, _ := st.Decision().GetRecordsInRange(traderID, decStart, decEnd, 200)
	base := replayBase(pos.Symbol)
	touched := make([]*store.DecisionRecord, 0, len(records))
	for _, rec := range records {
		if decisionTouches(rec, base) {
			touched = append(touched, rec)
		}
	}
	const maxCycles = 16
	if len(touched) > maxCycles {
		touched = append(touched[:maxCycles/2], touched[len(touched)-maxCycles/2:]...)
	}
	cycles := make([]gin.H, 0, len(touched))
	for _, rec := range touched {
		enrichDecisionFromEquity(st, rec)
		role := "hold"
		for _, a := range rec.Decisions {
			if replayBase(a.Symbol) != base {
				continue
			}
			act := strings.ToLower(a.Action)
			switch {
			case strings.HasPrefix(act, "open"):
				role = "open"
			case strings.HasPrefix(act, "close") || strings.Contains(act, "reduce"):
				role = "close"
			}
		}
		var upnl *float64
		for _, p := range rec.Positions {
			if replayBase(p.Symbol) == base {
				v := p.UnrealizedProfit
				upnl = &v
			}
		}
		cycles = append(cycles, gin.H{
			"role":             role,
			"unrealized_pnl":   upnl,
			"record":           rec,
			"timestamp_ms":     rec.Timestamp.UnixMilli(),
			"within_hold":      rec.Timestamp.UnixMilli() >= entry && rec.Timestamp.UnixMilli() <= exit,
			"cycles_in_window": len(records),
		})
	}

	equity := make([]gin.H, 0)
	if snaps, serr := st.Equity().GetByTimeRange(traderID, time.UnixMilli(from), time.UnixMilli(to)); serr == nil {
		step := 1
		if len(snaps) > 200 {
			step = int(math.Ceil(float64(len(snaps)) / 200))
		}
		for i := 0; i < len(snaps); i += step {
			equity = append(equity, gin.H{"time": snaps[i].Timestamp.UnixMilli(), "equity": snaps[i].TotalEquity})
		}
	}

	pnlPct := 0.0
	if pos.EntryPrice > 0 && pos.ExitPrice > 0 {
		pnlPct = (pos.ExitPrice - pos.EntryPrice) / pos.EntryPrice * 100
		if strings.EqualFold(pos.Side, "short") || strings.EqualFold(pos.Side, "sell") {
			pnlPct = -pnlPct
		}
	}
	lev := float64(pos.Leverage)
	if lev < 1 {
		lev = 1
	}
	captured := 0.0
	if mfe > 0 {
		captured = round2(pnlPct / mfe * 100)
	}

	writeJSON(c, http.StatusOK, gin.H{
		"position":     pos,
		"exchange":     exchange,
		"kline_symbol": symbol,
		"interval":     interval,
		"interval_ms":  ivMs,
		"window_start": from,
		"window_end":   to,
		"candles":      candles,
		"kline_error":  klineErr,
		"excursion": gin.H{
			"price_move_pct":    round2(pnlPct),
			"mfe_pct":           mfe,
			"mae_pct":           mae,
			"mfe_at":            mfeAt,
			"mae_at":            maeAt,
			"mfe_on_margin_pct": round2(mfe * lev),
			"mae_on_margin_pct": round2(mae * lev),
			"captured_pct":      captured,
		},
		"cycles": cycles,
		"equity": equity,
	})
}
