package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"strand/internal/settings"
)

func TestGuestAccessKeepsAccountDataProtected(t *testing.T) {
	cfg := settings.Settings{}
	cfg.API.Mode = "test"
	cfg.API.Token = "test-operator-token"
	h := Handler(&Service{}, cfg)

	cases := []struct {
		method string
		path   string
		want   int
	}{
		{http.MethodGet, "/api/planning/markets?venue=unsupported", http.StatusOK},
		{http.MethodGet, "/api/planning/candles", http.StatusBadRequest},
		{http.MethodGet, "/api/planning/instrument", http.StatusBadRequest},
		{http.MethodGet, "/api/strategies/default-config", http.StatusOK},
		{http.MethodGet, "/api/planning/state", http.StatusUnauthorized},
		{http.MethodGet, "/api/planning/conversations", http.StatusUnauthorized},
		{http.MethodGet, "/api/planning/preferences", http.StatusUnauthorized},
		{http.MethodGet, "/api/planning/account", http.StatusUnauthorized},
		{http.MethodGet, "/api/planning/ai500", http.StatusUnauthorized},
		{http.MethodGet, "/api/strategies", http.StatusUnauthorized},
		{http.MethodGet, "/api/exchanges", http.StatusUnauthorized},
		{http.MethodGet, "/api/chat/sessions", http.StatusUnauthorized},
		{http.MethodPost, "/api/planning/execute", http.StatusUnauthorized},
		{http.MethodPost, "/api/chat/completions", http.StatusUnauthorized},
	}
	for _, tc := range cases {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))
		if w.Code != tc.want {
			t.Errorf("%s %s: status=%d, want %d", tc.method, tc.path, w.Code, tc.want)
		}
	}
}
