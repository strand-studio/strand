package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"strand/internal/account"
	"strand/internal/auth"
	"strand/internal/engine"
	"strand/internal/settings"
	"strand/internal/store"
)

func TestPasswordForgotAndReset(t *testing.T) {
	auth.SetJWTSecret("test-secret-reset-0123456789ab")

	dir := t.TempDir()
	st, err := store.New(filepath.Join(dir, "reset.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	eng := engine.NewEngine(settings.Settings{})
	eng.UseStoreForTest(st)
	svc := NewService(eng, "test").(*Service)
	cfg := settings.Settings{}
	cfg.API.Mode = "test"
	r := Handler(svc, cfg)

	regBody := `{"email":"reset@example.com","password":"secret12"}`
	req := httptest.NewRequest(http.MethodPost, "/api/register", bytes.NewBufferString(regBody))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("register status=%d body=%s", w.Code, w.Body.String())
	}

	forgot := httptest.NewRequest(http.MethodPost, "/api/password/forgot", bytes.NewBufferString(`{"email":"reset@example.com"}`))
	forgot.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, forgot)
	if w.Code != http.StatusOK {
		t.Fatalf("forgot status=%d body=%s", w.Code, w.Body.String())
	}

	resetRow, err := st.User().GetPasswordReset("reset@example.com")
	if err != nil || resetRow == nil {
		t.Fatalf("reset row: %v", err)
	}

	// Issue a known code through the shared helper, then complete it over HTTP.
	code, issued, err := account.IssueReset(st, "reset@example.com")
	if err != nil || !issued {
		t.Fatalf("reissue: %v issued=%v", err, issued)
	}

	bad := httptest.NewRequest(http.MethodPost, "/api/password/reset", bytes.NewBufferString(`{"email":"reset@example.com","code":"BADCODE1","new_password":"newpass1"}`))
	bad.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, bad)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("bad code status=%d body=%s", w.Code, w.Body.String())
	}

	okBody, _ := json.Marshal(map[string]string{
		"email":        "reset@example.com",
		"code":         code,
		"new_password": "newpass1",
	})
	okReq := httptest.NewRequest(http.MethodPost, "/api/password/reset", bytes.NewBuffer(okBody))
	okReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, okReq)
	if w.Code != http.StatusOK {
		t.Fatalf("reset status=%d body=%s", w.Code, w.Body.String())
	}

	login := httptest.NewRequest(http.MethodPost, "/api/login", bytes.NewBufferString(`{"email":"reset@example.com","password":"newpass1"}`))
	login.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, login)
	if w.Code != http.StatusOK {
		t.Fatalf("login after reset status=%d body=%s", w.Code, w.Body.String())
	}

	unknown := httptest.NewRequest(http.MethodPost, "/api/password/forgot", bytes.NewBufferString(`{"email":"missing@example.com"}`))
	unknown.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, unknown)
	if w.Code != http.StatusOK {
		t.Fatalf("unknown forgot status=%d body=%s", w.Code, w.Body.String())
	}
}
