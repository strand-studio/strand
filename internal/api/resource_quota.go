package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"strand/internal/security"
	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

type providerBalance struct {
	ModelID   string   `json:"model_id"`
	Name      string   `json:"name"`
	Provider  string   `json:"provider"`
	Remaining *float64 `json:"remaining,omitempty"`
	Currency  string   `json:"currency,omitempty"`
	Available bool     `json:"available"`
	Source    string   `json:"source"` // provider | unavailable
	Note      string   `json:"note,omitempty"`
}

type balanceCacheEntry struct {
	at  time.Time
	row providerBalance
}

var (
	balanceCache    sync.Map
	balanceCacheTTL = 2 * time.Minute
	quotaHTTPClient = security.SafeHTTPClient(8 * time.Second)
)

func probeProviderBalances(models []*store.AIModel) []gin.H {
	out := make([]gin.H, 0)
	for _, m := range models {
		if m == nil || !m.Enabled {
			continue
		}
		row := probeOneProviderBalance(m)
		item := gin.H{
			"model_id":  row.ModelID,
			"name":      row.Name,
			"provider":  row.Provider,
			"available": row.Available,
			"source":    row.Source,
		}
		if row.Remaining != nil {
			item["remaining"] = *row.Remaining
		}
		if row.Currency != "" {
			item["currency"] = row.Currency
		}
		if row.Note != "" {
			item["note"] = row.Note
		}
		out = append(out, item)
	}
	return out
}

func probeOneProviderBalance(m *store.AIModel) providerBalance {
	row := providerBalance{
		ModelID:  m.ID,
		Name:     m.Name,
		Provider: strings.ToLower(strings.TrimSpace(m.Provider)),
		Source:   "unavailable",
	}
	if cached, ok := balanceCache.Load(m.ID); ok {
		entry := cached.(balanceCacheEntry)
		if time.Since(entry.at) < balanceCacheTTL {
			return entry.row
		}
	}
	key := strings.TrimSpace(string(m.APIKey))
	if key == "" {
		row.Note = "API key missing"
		return row
	}
	switch row.Provider {
	case "deepseek":
		remain, currency, err := fetchDeepSeekBalance(key)
		if err != nil {
			row.Note = "provider balance unavailable"
			break
		}
		row.Remaining = &remain
		row.Currency = currency
		row.Available = remain > 0
		row.Source = "provider"
	case "kimi":
		remain, err := fetchKimiBalance(key)
		if err != nil {
			row.Note = "provider balance unavailable"
			break
		}
		row.Remaining = &remain
		row.Currency = "CNY"
		row.Available = remain > 0
		row.Source = "provider"
	default:
		row.Note = "provider does not publish remaining quota"
	}
	balanceCache.Store(m.ID, balanceCacheEntry{at: time.Now(), row: row})
	return row
}

func fetchDeepSeekBalance(apiKey string) (float64, string, error) {
	req, err := http.NewRequest(http.MethodGet, "https://api.deepseek.com/user/balance", nil)
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Accept", "application/json")
	resp, err := quotaHTTPClient.Do(req)
	if err != nil {
		return 0, "", err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return 0, "", err
	}
	if resp.StatusCode != http.StatusOK {
		return 0, "", fmt.Errorf("deepseek balance http %d", resp.StatusCode)
	}
	var parsed struct {
		IsAvailable  bool `json:"is_available"`
		BalanceInfos []struct {
			Currency     string `json:"currency"`
			TotalBalance string `json:"total_balance"`
		} `json:"balance_infos"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return 0, "", err
	}
	if len(parsed.BalanceInfos) == 0 {
		return 0, "", fmt.Errorf("deepseek balance empty")
	}
	info := parsed.BalanceInfos[0]
	for _, candidate := range parsed.BalanceInfos {
		if strings.EqualFold(candidate.Currency, "USD") {
			info = candidate
			break
		}
	}
	remain, err := strconv.ParseFloat(strings.TrimSpace(info.TotalBalance), 64)
	if err != nil {
		return 0, "", err
	}
	currency := strings.TrimSpace(info.Currency)
	if currency == "" {
		currency = "USD"
	}
	return remain, currency, nil
}

func fetchKimiBalance(apiKey string) (float64, error) {
	req, err := http.NewRequest(http.MethodGet, "https://api.moonshot.cn/v1/users/me/balance", nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Accept", "application/json")
	resp, err := quotaHTTPClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return 0, err
	}
	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("kimi balance http %d", resp.StatusCode)
	}
	var parsed struct {
		Data struct {
			AvailableBalance float64 `json:"available_balance"`
		} `json:"data"`
		AvailableBalance float64 `json:"available_balance"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return 0, err
	}
	if parsed.Data.AvailableBalance != 0 {
		return parsed.Data.AvailableBalance, nil
	}
	return parsed.AvailableBalance, nil
}
