package api

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"strand/internal/security"
	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

// ExchangePermissionReport is the read / trade / withdraw matrix shown after an
// exchange account probe. Unknown means the venue does not publish that flag.
type ExchangePermissionReport struct {
	ExchangeType string `json:"exchange_type"`
	Testnet      bool   `json:"testnet"`
	CanRead      bool   `json:"can_read"`
	CanTrade     string `json:"can_trade"`     // yes | no | unknown
	CanWithdraw  string `json:"can_withdraw"`  // yes | no | unknown
	WithdrawRisk bool   `json:"withdraw_risk"` // true when the key can withdraw
	Source       string `json:"source"`
	Note         string `json:"note,omitempty"`
}

func (s *Service) consoleExchangePermissions(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := strings.TrimSpace(c.Param("id"))
	ex, err := st.Exchange().GetByID(userID, id)
	if err != nil || ex == nil {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "exchange not found"})
		return
	}
	report := probeExchangePermissions(ex)
	writeJSON(c, http.StatusOK, report)
}

func (s *Service) consoleExchangePermissionMatrix(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	list, err := st.Exchange().List(currentUserID(c))
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	out := make([]gin.H, 0, len(list))
	for _, ex := range list {
		if ex == nil {
			continue
		}
		report := probeExchangePermissions(ex)
		out = append(out, gin.H{
			"id":            ex.ID,
			"account_name":  ex.AccountName,
			"exchange_type": ex.ExchangeType,
			"testnet":       ex.Testnet,
			"can_read":      report.CanRead,
			"can_trade":     report.CanTrade,
			"can_withdraw":  report.CanWithdraw,
			"withdraw_risk": report.WithdrawRisk,
			"source":        report.Source,
			"note":          report.Note,
		})
	}
	writeJSON(c, http.StatusOK, gin.H{"accounts": out})
}

func probeExchangePermissions(ex *store.Exchange) ExchangePermissionReport {
	venue := strings.ToLower(strings.TrimSpace(ex.ExchangeType))
	report := ExchangePermissionReport{
		ExchangeType: venue,
		Testnet:      ex.Testnet,
		CanTrade:     "unknown",
		CanWithdraw:  "unknown",
		Source:       "probe",
	}
	in := exchangeCredentialInput{
		ExchangeType:            venue,
		APIKey:                  string(ex.APIKey),
		SecretKey:               string(ex.SecretKey),
		Passphrase:              string(ex.Passphrase),
		Testnet:                 ex.Testnet,
		HyperliquidWalletAddr:   ex.HyperliquidWalletAddr,
		HyperliquidUnifiedAcct:  ex.HyperliquidUnifiedAcct,
		AsterUser:               ex.AsterUser,
		AsterSigner:             ex.AsterSigner,
		AsterPrivateKey:         string(ex.AsterPrivateKey),
		LighterWalletAddr:       ex.LighterWalletAddr,
		LighterPrivateKey:       string(ex.LighterPrivateKey),
		LighterAPIKeyPrivateKey: string(ex.LighterAPIKeyPrivateKey),
		LighterAPIKeyIndex:      ex.LighterAPIKeyIndex,
		UserID:                  ex.UserID,
		ExchangeID:              ex.ID,
		PaperBalance:            ex.PaperBalance,
	}
	if err := testExchangeCredentials(in); err != nil {
		report.Note = err.Error()
		return report
	}
	report.CanRead = true
	if venue == "paper" {
		report.CanTrade = "yes"
		report.CanWithdraw = "no"
		report.Source = "paper"
		report.Note = "Simulated account. Orders stay in Strand and cannot withdraw funds."
		return report
	}

	if venue == "binance" && !ex.Testnet {
		if flags, err := binanceAPIRestrictions(string(ex.APIKey), string(ex.SecretKey)); err == nil {
			report.Source = "binance_api_restrictions"
			if flags.EnableFutures || flags.EnableSpotAndMarginTrading {
				report.CanTrade = "yes"
			} else {
				report.CanTrade = "no"
			}
			if flags.EnableWithdrawals {
				report.CanWithdraw = "yes"
				report.WithdrawRisk = true
				report.Note = "This API key can withdraw. Disable withdrawal permission on the exchange."
			} else {
				report.CanWithdraw = "no"
			}
			return report
		} else {
			report.Note = "Account is readable. Binance did not return the key permission flags."
		}
	}

	if venue == "hyperliquid" || venue == "lighter" || venue == "aster" {
		report.CanTrade = "yes"
		report.CanWithdraw = "unknown"
		report.Note = "Wallet agents can trade. Withdrawal stays on the main wallet, not this agent key."
		return report
	}

	report.CanTrade = "unknown"
	report.Note = "Account is readable. This venue does not publish a trade/withdraw permission flag; confirm the key cannot withdraw."
	return report
}

type binanceAPIRestriction struct {
	EnableWithdrawals          bool `json:"enableWithdrawals"`
	EnableSpotAndMarginTrading bool `json:"enableSpotAndMarginTrading"`
	EnableFutures              bool `json:"enableFutures"`
}

func binanceAPIRestrictions(apiKey, secret string) (*binanceAPIRestriction, error) {
	if strings.TrimSpace(apiKey) == "" || strings.TrimSpace(secret) == "" {
		return nil, fmt.Errorf("missing api key")
	}
	ts := strconv.FormatInt(time.Now().UnixMilli(), 10)
	query := "timestamp=" + ts + "&recvWindow=5000"
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(query))
	sig := hex.EncodeToString(mac.Sum(nil))
	endpoint := "https://api.binance.com/sapi/v1/account/apiRestrictions?" + query + "&signature=" + url.QueryEscape(sig)
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-MBX-APIKEY", apiKey)
	client := security.SafeHTTPClient(8 * time.Second)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("apiRestrictions HTTP %d", resp.StatusCode)
	}
	var out binanceAPIRestriction
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, err
	}
	return &out, nil
}
