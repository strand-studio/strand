package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestClientIPIgnoresSpoofedForwardedFor(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	if err := r.SetTrustedProxies(trustedProxyCIDRs); err != nil {
		t.Fatalf("trusted proxies: %v", err)
	}
	var got string
	r.GET("/ip", func(c *gin.Context) { got = c.ClientIP() })

	cases := []struct {
		name, remote, xff, want string
	}{
		{"direct public client spoofing XFF", "203.0.113.7:5000", "1.2.3.4", "203.0.113.7"},
		{"behind local nginx", "172.18.0.3:40000", "198.51.100.9", "198.51.100.9"},
		{"nginx appends real IP after spoofed one", "172.18.0.3:40000", "1.2.3.4, 198.51.100.9", "198.51.100.9"},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(http.MethodGet, "/ip", nil)
		req.RemoteAddr = tc.remote
		req.Header.Set("X-Forwarded-For", tc.xff)
		r.ServeHTTP(httptest.NewRecorder(), req)
		if got != tc.want {
			t.Errorf("%s: ClientIP = %q, want %q", tc.name, got, tc.want)
		}
	}
}
