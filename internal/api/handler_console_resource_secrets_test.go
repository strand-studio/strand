package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"strand/internal/auth"
	"strand/internal/engine"
	"strand/internal/settings"
	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

func newResourceSecretsTestServer(t *testing.T) (http.Handler, *store.Store) {
	t.Helper()
	auth.SetJWTSecret("test-secret-resource-reveal-0123")
	st, err := store.New(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	eng := engine.NewEngine(settings.Settings{})
	eng.UseStoreForTest(st)
	svc := NewService(eng, "test").(*Service)
	cfg := settings.Settings{}
	cfg.API.Token = "tok"
	cfg.API.Mode = "test"
	return Handler(svc, cfg), st
}

func registerResourceUser(t *testing.T, r http.Handler, email string) (token, userID string) {
	t.Helper()
	body := `{"email":"` + email + `","password":"secret12"}`
	req := httptest.NewRequest(http.MethodPost, "/api/register", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var reg struct {
		Token  string `json:"token"`
		UserID string `json:"user_id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &reg); err != nil || reg.Token == "" || reg.UserID == "" {
		t.Fatalf("register status=%d body=%s", w.Code, w.Body.String())
	}
	return reg.Token, reg.UserID
}

func doResourceRequest(t *testing.T, r http.Handler, method, path, token, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	out := map[string]any{}
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func TestResourceDetailMasksAndRevealReturnsPlaintext(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r, st := newResourceSecretsTestServer(t)
	token, userID := registerResourceUser(t, r, "reveal@example.com")

	const apiKey = "binance-api-key-ABCD1234"
	const secret = "binance-secret-WXYZ9876"
	id, err := st.Exchange().Create(userID, "binance", "main", true,
		apiKey, secret, "", false, "", false, false, "", "", "", "", "", "", 0)
	if err != nil {
		t.Fatalf("create exchange: %v", err)
	}

	code, detail := doResourceRequest(t, r, http.MethodGet, "/api/resources/exchange/"+id+"/detail", token, "")
	if code != http.StatusOK {
		t.Fatalf("detail status=%d body=%v", code, detail)
	}
	raw, _ := json.Marshal(detail)
	if bytes.Contains(raw, []byte(apiKey)) || bytes.Contains(raw, []byte(secret)) {
		t.Fatalf("detail leaked plaintext: %s", raw)
	}
	fields, _ := detail["fields"].([]any)
	var apiField map[string]any
	for _, f := range fields {
		m, _ := f.(map[string]any)
		if m["key"] == "api_key" {
			apiField = m
		}
	}
	if apiField == nil || apiField["secret"] != true || apiField["value"] != "••••1234" || apiField["has_value"] != true {
		t.Fatalf("api_key field=%v", apiField)
	}

	code, revealed := doResourceRequest(t, r, http.MethodPost, "/api/resources/exchange/"+id+"/reveal", token, `{"field":"secret_key"}`)
	if code != http.StatusOK || revealed["value"] != secret {
		t.Fatalf("reveal status=%d body=%v", code, revealed)
	}

	code, _ = doResourceRequest(t, r, http.MethodPost, "/api/resources/exchange/"+id+"/reveal", token, `{"field":"account_name"}`)
	if code != http.StatusBadRequest {
		t.Fatalf("reveal non-secret status=%d", code)
	}

	otherToken, _ := registerResourceUser(t, r, "other@example.com")
	code, _ = doResourceRequest(t, r, http.MethodPost, "/api/resources/exchange/"+id+"/reveal", otherToken, `{"field":"secret_key"}`)
	if code != http.StatusNotFound {
		t.Fatalf("other user reveal status=%d", code)
	}
}
