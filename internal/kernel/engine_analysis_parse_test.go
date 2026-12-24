package kernel

import (
	"strings"
	"testing"
)

func TestExtractDecisionsRejectsTruncatedReasoning(t *testing.T) {
	_, err := extractDecisions("<reasoning>\nBTC made a strong impulse move from ~4")
	if err == nil || !strings.Contains(err.Error(), "truncated completion") {
		t.Fatalf("expected truncated completion, got %v", err)
	}
}

func TestExtractDecisionsParsesClosedTags(t *testing.T) {
	raw := "<reasoning>flat book</reasoning>\n<decision>\n[{\"symbol\":\"BTCUSDT\",\"action\":\"wait\"}]\n</decision>"
	got, err := extractDecisions(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Symbol != "BTCUSDT" || got[0].Action != "wait" {
		t.Fatalf("got %#v", got)
	}
}
