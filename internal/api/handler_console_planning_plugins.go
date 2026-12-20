package api

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"strand/internal/market"

	"github.com/gin-gonic/gin"
)

type planningPluginManifest struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Enabled     bool   `json:"enabled"`
}

var (
	planningPluginMu    sync.Mutex
	planningPluginPrefs = map[string]map[string]bool{}
)

func defaultPlanningPlugins() []planningPluginManifest {
	return []planningPluginManifest{
		{
			ID:          "funding",
			Name:        "Funding rate",
			Description: "Latest perpetual funding rate (public exchange data).",
			Enabled:     true,
		},
		{
			ID:          "open_interest",
			Name:        "Open interest",
			Description: "Open interest snapshot for the selected market (public data).",
			Enabled:     true,
		},
	}
}

func (s *Service) planningPluginsFor(userID string) []planningPluginManifest {
	base := defaultPlanningPlugins()
	planningPluginMu.Lock()
	defer planningPluginMu.Unlock()
	prefs := planningPluginPrefs[userID]
	if prefs == nil {
		return base
	}
	out := make([]planningPluginManifest, len(base))
	for i, item := range base {
		out[i] = item
		if enabled, ok := prefs[item.ID]; ok {
			out[i].Enabled = enabled
		}
	}
	return out
}

func (s *Service) consolePlanningDataPlugins(c *gin.Context) {
	userID := currentUserID(c)
	if c.Request.Method == http.MethodGet {
		writeJSON(c, http.StatusOK, s.planningPluginsFor(userID))
		return
	}
	var body struct {
		ID      string `json:"id"`
		Enabled bool   `json:"enabled"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	id := strings.TrimSpace(body.ID)
	known := false
	for _, item := range defaultPlanningPlugins() {
		if item.ID == id {
			known = true
			break
		}
	}
	if !known {
		writeErr(c, http.StatusBadRequest, fmt.Errorf("unknown data plugin %q", id))
		return
	}
	planningPluginMu.Lock()
	if planningPluginPrefs[userID] == nil {
		planningPluginPrefs[userID] = map[string]bool{}
	}
	planningPluginPrefs[userID][id] = body.Enabled
	planningPluginMu.Unlock()
	writeJSON(c, http.StatusOK, s.planningPluginsFor(userID))
}

func (s *Service) consolePlanningPluginData(c *gin.Context) {
	userID := currentUserID(c)
	plugin := strings.TrimSpace(c.Query("plugin"))
	venue := normalizeExchangeQuery(c.DefaultQuery("venue", "binance"))
	symbol := strings.TrimSpace(c.Query("symbol"))
	if plugin == "" || symbol == "" {
		writeErr(c, http.StatusBadRequest, errors.New("plugin and symbol required"))
		return
	}
	enabled := false
	for _, item := range s.planningPluginsFor(userID) {
		if item.ID == plugin {
			enabled = item.Enabled
			break
		}
	}
	if !enabled {
		writeErr(c, http.StatusBadRequest, errors.New("enable this data plugin before reading it"))
		return
	}

	now := time.Now().UTC().Format(time.RFC3339Nano)
	switch plugin {
	case "funding", "open_interest":
		marketSymbol := planningPublicMarketSymbol(venue, symbol)
		data, err := market.Get(marketSymbol)
		if err != nil {
			writeErr(c, http.StatusBadGateway, err)
			return
		}
		metrics := []gin.H{}
		notice := "Public market data · free exchange feed."
		if plugin == "funding" {
			metrics = append(metrics, gin.H{
				"key": "funding_rate", "label": "Funding rate",
				"value": strconv.FormatFloat(data.FundingRate, 'f', -1, 64), "unit": "fraction",
			})
		} else {
			oiLatest, oiAvg := 0.0, 0.0
			if data.OpenInterest != nil {
				oiLatest = data.OpenInterest.Latest
				oiAvg = data.OpenInterest.Average
			}
			metrics = append(metrics,
				gin.H{"key": "oi_latest", "label": "Open interest", "value": strconv.FormatFloat(oiLatest, 'f', -1, 64), "unit": "contracts"},
				gin.H{"key": "oi_average", "label": "OI average", "value": strconv.FormatFloat(oiAvg, 'f', -1, 64), "unit": "contracts"},
			)
			if data.OpenInterest == nil {
				notice = "Open interest was unavailable for this symbol; values are zero."
			}
		}
		writeJSON(c, http.StatusOK, gin.H{
			"plugin":   plugin,
			"venue":    venue,
			"symbol":   symbol,
			"source":   "public_market",
			"observed": now,
			"notice":   notice,
			"metrics":  metrics,
		})
	default:
		writeErr(c, http.StatusBadRequest, fmt.Errorf("unsupported plugin %q", plugin))
	}
}

func planningPublicMarketSymbol(venue, symbol string) string {
	s := strings.ToUpper(strings.TrimSpace(symbol))
	s = strings.TrimPrefix(s, "XYZ:")
	switch venue {
	case "hyperliquid", "lighter", "aster":
		if !strings.HasSuffix(s, "USDT") {
			s += "USDT"
		}
	case "okx":
		s = strings.ReplaceAll(s, "-", "")
		s = strings.TrimSuffix(s, "SWAP")
	default:
		s = strings.ReplaceAll(s, "-", "")
		s = strings.TrimSuffix(s, "SWAP")
	}
	return market.Normalize(s)
}
