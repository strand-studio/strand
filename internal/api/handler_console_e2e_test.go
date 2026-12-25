package api

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"strand/internal/auth"
	"strand/internal/engine"
	"strand/internal/settings"
	"strand/internal/store"
	"strand/internal/trader"
)

type e2eClient struct {
	t *testing.T
	h http.Handler
}

func (e e2eClient) do(method, path, token string, body any) (int, map[string]any) {
	e.t.Helper()
	var rd *bytes.Reader
	switch b := body.(type) {
	case nil:
		rd = bytes.NewReader(nil)
	case string:
		rd = bytes.NewReader([]byte(b))
	default:
		raw, _ := json.Marshal(b)
		rd = bytes.NewReader(raw)
	}
	req := httptest.NewRequest(method, path, rd)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, req)
	out := map[string]any{}
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func (e e2eClient) register(email string) (token, userID string) {
	e.t.Helper()
	code, out := e.do(http.MethodPost, "/api/register", "", map[string]string{"email": email, "password": "secret123"})
	if code != http.StatusOK {
		e.t.Fatalf("register %s: %d %v", email, code, out)
	}
	return out["token"].(string), out["user_id"].(string)
}

// sealForTest mirrors web/src/lib/crypto.ts encryptSensitiveData.
func sealForTest(t *testing.T, pubPEM string, plaintext []byte) map[string]any {
	t.Helper()
	block, _ := pem.Decode([]byte(pubPEM))
	if block == nil {
		t.Fatal("public key PEM")
	}
	pubAny, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	key := make([]byte, 32)
	iv := make([]byte, 12)
	_, _ = rand.Read(key)
	_, _ = rand.Read(iv)
	ts := time.Now().Unix()
	aad, _ := json.Marshal(map[string]any{"userId": "", "sessionId": "", "ts": ts, "purpose": transportPurpose})
	blk, _ := aes.NewCipher(key)
	gcm, _ := cipher.NewGCM(blk)
	ct := gcm.Seal(nil, iv, plaintext, aad)
	wrapped, err := rsa.EncryptOAEP(sha256.New(), rand.Reader, pubAny.(*rsa.PublicKey), key, nil)
	if err != nil {
		t.Fatal(err)
	}
	enc := base64.RawURLEncoding.EncodeToString
	return map[string]any{"wrappedKey": enc(wrapped), "iv": enc(iv), "ciphertext": enc(ct), "aad": enc(aad), "ts": ts}
}

// TestE2E_MainPathAndP0Guards walks register → BYOK model (encrypted) →
// exchange → trader → preflight → close route → leaderboard / admin rules.
func TestE2E_MainPathAndP0Guards(t *testing.T) {
	auth.SetJWTSecret("test-secret-e2e-0123456789abcdef")
	dir := t.TempDir()
	st, err := store.New(filepath.Join(dir, "test.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	eng := engine.NewEngine(settings.Settings{})
	eng.UseStoreForTest(st)
	svc := NewService(eng, "test").(*Service)
	cfg := settings.Settings{}
	cfg.API.Token = "test-api-token"
	cfg.API.Mode = "test"
	cfg.Data.Dir = dir
	e := e2eClient{t: t, h: Handler(svc, cfg)}

	ownerTok, ownerID := e.register("owner@example.com")
	userTok, _ := e.register("member@example.com")

	// Transport encryption is live and round-trips through PUT /models.
	_, cc := e.do(http.MethodGet, "/api/crypto/config", "", nil)
	if cc["transport_encryption"] != true {
		t.Fatalf("transport_encryption should be on: %v", cc)
	}
	_, pk := e.do(http.MethodGet, "/api/crypto/public-key", "", nil)
	pub, _ := pk["public_key"].(string)
	if !strings.Contains(pub, "BEGIN PUBLIC KEY") {
		t.Fatalf("public key: %v", pk)
	}
	sealed := sealForTest(t, pub, []byte(`{"models":{"deepseek":{"enabled":true}}}`))
	if code, out := e.do(http.MethodPut, "/api/models", ownerTok, sealed); code != http.StatusOK {
		t.Fatalf("encrypted PUT /models: %d %v", code, out)
	}
	models, err := st.AIModel().List(ownerID)
	if err != nil || len(models) == 0 || !models[0].Enabled {
		t.Fatalf("model not saved from encrypted payload: %v %+v", err, models)
	}
	sealed["ts"] = time.Now().Add(-time.Hour).Unix()
	if code, _ := e.do(http.MethodPut, "/api/models", ownerTok, sealed); code != http.StatusBadRequest {
		t.Fatalf("stale envelope should be rejected, got %d", code)
	}

	// Exchange + trader + preflight.
	exID, err := st.Exchange().Create(ownerID, "binance", "E2E Binance", true,
		"k", "s", "", false, "", false, false, "", "", "", "", "", "", 0)
	if err != nil {
		t.Fatalf("exchange: %v", err)
	}
	code, tr := e.do(http.MethodPost, "/api/traders", ownerTok, map[string]any{
		"name": "E2E", "ai_model_id": models[0].ID, "exchange_id": exID,
	})
	if code != http.StatusOK {
		t.Fatalf("create trader: %d %v", code, tr)
	}
	traderID, _ := tr["trader_id"].(string)
	if traderID == "" {
		traderID, _ = tr["id"].(string)
	}
	if traderID == "" {
		t.Fatalf("trader id missing: %v", tr)
	}

	// Partial update keeps fields the client did not send.
	if code, out := e.do(http.MethodPut, "/api/traders/"+traderID, ownerTok, map[string]any{
		"custom_prompt": "keep me", "trading_symbols": "BTCUSDT,ETHUSDT", "use_oi_top": true,
	}); code != http.StatusOK {
		t.Fatalf("full update: %d %v", code, out)
	}
	if code, out := e.do(http.MethodPut, "/api/traders/"+traderID, ownerTok, map[string]any{
		"name": "E2E renamed",
	}); code != http.StatusOK {
		t.Fatalf("partial update: %d %v", code, out)
	}
	if saved, err := st.Trader().GetByID(traderID); err != nil || saved.Name != "E2E renamed" ||
		saved.CustomPrompt != "keep me" || saved.TradingSymbols != "BTCUSDT,ETHUSDT" || !saved.UseOITop {
		t.Fatalf("partial update wiped fields: %v %+v", err, saved)
	}

	if code, out := e.do(http.MethodPost, "/api/launch/preflight", ownerTok, map[string]string{
		"ai_model_id": models[0].ID, "exchange_id": exID,
	}); code != http.StatusOK || out["checks"] == nil {
		t.Fatalf("preflight: %d %v", code, out)
	}

	// Deployment-wide alert channels are admin only.
	if code, _ := e.do(http.MethodGet, "/api/notify/discord", userTok, nil); code != http.StatusForbidden {
		t.Fatalf("non-admin GET /notify should be 403, got %d", code)
	}
	if code, _ := e.do(http.MethodPost, "/api/notify/slack", userTok,
		map[string]string{"webhook_url": "https://hooks.slack.com/services/x"}); code != http.StatusForbidden {
		t.Fatalf("non-admin POST /notify should be 403, got %d", code)
	}
	if code, _ := e.do(http.MethodPost, "/api/telegram", userTok,
		map[string]string{"bot_token": "123:abc"}); code != http.StatusForbidden {
		t.Fatalf("non-admin POST /telegram should be 403, got %d", code)
	}

	// Close-position route exists, is owner-scoped and validates input.
	if code, _ := e.do(http.MethodPost, "/api/traders/"+traderID+"/close-position", userTok,
		map[string]string{"symbol": "BTCUSDT", "side": "LONG"}); code != http.StatusNotFound {
		t.Fatalf("foreign close-position should be 404, got %d", code)
	}
	if code, _ := e.do(http.MethodPost, "/api/traders/"+traderID+"/close-position", ownerTok,
		map[string]string{"symbol": "BTCUSDT", "side": "sideways"}); code != http.StatusBadRequest {
		t.Fatalf("bad side should be 400, got %d", code)
	}

	// Competition rules: setup owner only.
	rules := map[string]any{"reference_initial_usd": 500, "scoring": "normalized_initial"}
	if code, _ := e.do(http.MethodPut, "/api/competition/rules", userTok, rules); code != http.StatusForbidden {
		t.Fatalf("member PUT rules should be 403, got %d", code)
	}
	if code, out := e.do(http.MethodPut, "/api/competition/rules", ownerTok, rules); code != http.StatusOK {
		t.Fatalf("owner PUT rules: %d %v", code, out)
	}

	// Admin login only accepts the configured secret.
	if code, _ := e.do(http.MethodPost, "/api/admin-login", "", map[string]string{"password": "anything"}); code != http.StatusUnauthorized {
		t.Fatalf("admin-login with a guessed password should be 401, got %d", code)
	}
	if code, _ := e.do(http.MethodPost, "/api/admin-login", "", map[string]string{"password": "test-api-token"}); code != http.StatusOK {
		t.Fatalf("admin-login with API token should succeed, got %d", code)
	}
}

func TestTraderLoadErrorKey(t *testing.T) {
	cases := map[string]error{
		"trader.load.no_balance":          fmt.Errorf("failed to create trader: %w", trader.ErrNoTradingBalance),
		"trader.load.balance_unavailable": fmt.Errorf("failed to create trader: %w: timeout", trader.ErrBalanceUnavailable),
		"trader.load.testnet_unsupported": fmt.Errorf("failed to create trader: %w", trader.CheckTestnet("gate", true)),
		"":                                fmt.Errorf("failed to create trader: unsupported trading platform"),
	}
	for want, err := range cases {
		if got := traderLoadErrorKey(err); got != want {
			t.Fatalf("traderLoadErrorKey(%v)=%q want %q", err, got, want)
		}
	}
}

func TestCredentialBuildRejectsTestnetWithoutTestEnv(t *testing.T) {
	for _, ex := range []string{"gate", "bitget", "kucoin", "aster", "lighter", "indodax"} {
		_, err := buildCredentialExchangeTrader(exchangeCredentialInput{
			ExchangeType: ex, Testnet: true,
			APIKey: "k", SecretKey: "s", Passphrase: "p",
		})
		if !errors.Is(err, trader.ErrTestnetUnsupported) {
			t.Fatalf("%s testnet: err=%v want ErrTestnetUnsupported", ex, err)
		}
	}
	for _, ex := range []string{"binance", "bybit", "okx", "hyperliquid"} {
		if err := trader.CheckTestnet(ex, true); err != nil {
			t.Fatalf("%s testnet should be routable: %v", ex, err)
		}
	}
	if err := trader.CheckTestnet("gate", false); err != nil {
		t.Fatalf("mainnet gate: %v", err)
	}
}

func TestPublicCompetitionEntryStripsPrivateFields(t *testing.T) {
	in := map[string]any{
		"trader_id": "t1", "trader_name": "A", "ai_model": "deepseek", "exchange": "binance",
		"total_equity": 12345.6, "total_pnl": 99.0, "total_pnl_pct": 1.2,
		"system_prompt_template": "secret sauce", "position_count": 2, "margin_used_pct": 10.0, "is_running": true,
	}
	out := publicCompetitionEntry(in)
	for _, k := range []string{"total_equity", "total_pnl", "system_prompt_template"} {
		if _, ok := out[k]; ok {
			t.Fatalf("%s must not be public", k)
		}
	}
	if out["total_pnl_pct"] != 1.2 || out["trader_name"] != "A" {
		t.Fatalf("public fields lost: %v", out)
	}
}
