package mcp

import (
	"strings"
	"testing"
)

func TestParseMCPResponseRejectsLengthFinish(t *testing.T) {
	c := &Client{Cfg: DefaultConfig()}
	body := []byte(`{"choices":[{"finish_reason":"length","message":{"content":"<reasoning>partial"}}]}`)
	_, err := c.ParseMCPResponse(body)
	if err == nil || !strings.Contains(err.Error(), "truncated completion") {
		t.Fatalf("expected truncated completion, got %v", err)
	}
	if !c.IsRetryableError(err) {
		t.Fatalf("truncated completion should retry, got %v", err)
	}
}

func TestParseMCPResponseRejectsUnclosedDecisionTag(t *testing.T) {
	c := &Client{Cfg: DefaultConfig()}
	body := []byte(`{"choices":[{"finish_reason":"stop","message":{"content":"<reasoning>ok</reasoning>\n<decision>\n[{\"symbol\":\"BTCUSDT\""}}]}`)
	_, err := c.ParseMCPResponse(body)
	if err == nil || !strings.Contains(err.Error(), "truncated completion") {
		t.Fatalf("expected truncated completion, got %v", err)
	}
}

func TestParseMCPResponseAcceptsCompleteTaggedReply(t *testing.T) {
	c := &Client{Cfg: DefaultConfig()}
	body := []byte(`{"choices":[{"finish_reason":"stop","message":{"content":"<reasoning>ok</reasoning>\n<decision>[{\"symbol\":\"BTCUSDT\",\"action\":\"wait\"}]</decision>"}}]}`)
	got, err := c.ParseMCPResponse(body)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got, "BTCUSDT") {
		t.Fatalf("content=%q", got)
	}
}

func TestDefaultMaxTokensFitsThinkingModels(t *testing.T) {
	if DefaultConfig().MaxTokens < 8192 {
		t.Fatalf("MaxTokens=%d, want at least 8192 so Autopilot JSON is not cut off", DefaultConfig().MaxTokens)
	}
}
