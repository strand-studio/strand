package api

import "testing"

func TestClassifyExchangeError(t *testing.T) {
	cases := map[string]string{
		`<APIError> code=-2015, msg=Invalid API-key, IP, or permissions for action.`:       errCodeKeyOrIP,
		`retCode=10010 Unmatched IP, please check your API key's bound IP addresses.`:      errCodeIPNotAllowed,
		`code=-2014, msg=API-key format invalid.`:                                          errCodeInvalidCredentials,
		`code=-1021, msg=Timestamp for this request is outside of the recvWindow.`:         errCodeClockSkew,
		`code=-2019, msg=Margin is insufficient.`:                                          errCodeInsufficientMargin,
		`Get "https://fapi.binance.com": dial tcp: lookup fapi.binance.com: no such host`:  errCodeNetwork,
		`context deadline exceeded`:                                                        errCodeTimeout,
		`HTTP 429 Too Many Requests`:                                                       errCodeRateLimited,
		`testnet is not available for this exchange; switch the account to Mainnet (gate)`: errCodeTestnetMismatch,
		`something odd happened`:                                                           errCodeUnavailable,
	}
	for msg, want := range cases {
		if got := classifyExchangeError(msg); got != want {
			t.Errorf("classifyExchangeError(%q) = %q, want %q", msg, got, want)
		}
	}
}

func TestClassifyExchangeErrorDigitBoundary(t *testing.T) {
	if got := classifyExchangeError("order id 120150 rejected"); got == errCodeKeyOrIP {
		t.Fatalf("digit needle matched inside a longer number: %q", got)
	}
	if got := classifyExchangeError("code 4011 weird"); got == errCodeInvalidCredentials {
		t.Fatalf("401 matched inside 4011")
	}
}

func TestClassifyAIError(t *testing.T) {
	cases := map[string]string{
		`AI connection failed: status 401: Incorrect API key provided`: errCodeInvalidCredentials,
		`status 402: Insufficient Balance`:                             errCodeAIQuota,
		`status 404: model not found`:                                  errCodeAIModelNotFound,
		`status 429: rate limit reached`:                               errCodeRateLimited,
	}
	for msg, want := range cases {
		if got := classifyAIError(msg); got != want {
			t.Errorf("classifyAIError(%q) = %q, want %q", msg, got, want)
		}
	}
}

func TestClassifyRuntimeError(t *testing.T) {
	if got := classifyRuntimeError("failed to get AI decision: status 402 insufficient balance"); got != errCodeAIQuota {
		t.Fatalf("runtime AI quota: %q", got)
	}
	if got := classifyRuntimeError("failed to build trading context: code=-2015 Invalid API-key, IP"); got != errCodeKeyOrIP {
		t.Fatalf("runtime exchange: %q", got)
	}
	if runtimeErrorHint(errCodeAIQuota) == "" || exchangeErrorHint(errCodeIPNotAllowed) == "" {
		t.Fatal("hints should not be empty")
	}
}

func TestEnrichStatusAttribution(t *testing.T) {
	st := map[string]any{
		"last_runtime_error": "failed to get AI decision: status 402 insufficient balance",
		"last_order_error":   "code=-2019 Margin is insufficient",
		"last_ai_error":      "status 404: model not found",
		"trading_error":      "agent not approved for this wallet",
	}
	enrichStatusAttribution(st)

	if st["last_runtime_error_code"] != errCodeAIQuota || st["last_runtime_error_source"] != "ai" || st["last_runtime_error_hint"] == "" {
		t.Fatalf("unexpected runtime attribution: %#v", st)
	}
	if st["last_order_error_code"] != errCodeInsufficientMargin || st["last_order_error_hint"] == "" {
		t.Fatalf("unexpected order attribution: %#v", st)
	}
	if st["last_ai_error_code"] != errCodeAIModelNotFound || st["last_ai_error_hint"] == "" {
		t.Fatalf("unexpected ai attribution: %#v", st)
	}
	if st["trading_error_code"] != errCodeAgentNotApproved || st["trading_error_hint"] == "" {
		t.Fatalf("unexpected trading attribution: %#v", st)
	}
}

