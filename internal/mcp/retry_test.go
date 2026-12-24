package mcp

import (
	"errors"
	"testing"
)

func TestIsRetryableDeadlineExceeded(t *testing.T) {
	c := &Client{Cfg: DefaultConfig()}
	err := errors.New(`failed to send request: Post "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions": context deadline exceeded`)
	if !c.IsRetryableError(err) {
		t.Fatalf("deadline exceeded should be retryable, got false for %v", err)
	}
	if c.IsRetryableError(errors.New("invalid api key")) {
		t.Fatal("auth errors must not retry")
	}
}
