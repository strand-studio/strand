package okx

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

type captureTransport struct{ header http.Header }

func (c *captureTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	c.header = req.Header.Clone()
	return &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(strings.NewReader(`{"code":"0","msg":"","data":[]}`)),
		Header:     make(http.Header),
	}, nil
}

func TestDemoHeaderFollowsNetwork(t *testing.T) {
	for _, demo := range []bool{false, true} {
		tr := &captureTransport{}
		c := NewOKXClient("k", "s", "p").WithDemo(demo)
		c.httpClient = &http.Client{Transport: tr}
		if _, err := c.doRequest("GET", okxAccountConfigPath, nil); err != nil {
			t.Fatal(err)
		}
		want := "0"
		if demo {
			want = "1"
		}
		if got := tr.header.Get("x-simulated-trading"); got != want {
			t.Fatalf("demo=%v x-simulated-trading=%q want %q", demo, got, want)
		}
	}
}
