package api

import (
	"regexp"
	"strings"
)

// Error attribution codes shared by preflight, credential tests and start
// failures. The web console maps each code to a localized cause + fix.
const (
	errCodeInvalidCredentials = "invalid_credentials"
	errCodeKeyOrIP            = "invalid_key_or_ip"
	errCodeIPNotAllowed       = "ip_not_allowed"
	errCodePermissionDenied   = "permission_denied"
	errCodeInsufficientMargin = "insufficient_margin"
	errCodeRateLimited        = "rate_limited"
	errCodeClockSkew          = "clock_skew"
	errCodeNetwork            = "network"
	errCodeTimeout            = "timeout"
	errCodeTestnetMismatch    = "testnet_mismatch"
	errCodeAgentNotApproved   = "agent_not_approved"
	errCodeAIQuota            = "ai_quota"
	errCodeAIModelNotFound    = "ai_model_not_found"
	errCodeUnavailable        = "unavailable"
)

type errorRule struct {
	code    string
	needles []string
}

// Ordered: the first rule that matches wins. Venue error codes are matched as
// whole tokens so "-2015" never fires on "-20150".
var exchangeErrorRules = []errorRule{
	{errCodeTestnetMismatch, []string{"testnet is not available", "testnet is not supported", "does not support testnet", "testnet not supported", "mainnet only"}},
	{errCodeKeyOrIP, []string{"code=-2015", "code:-2015", `"code":-2015`, "invalid api-key, ip, or permissions"}},
	{errCodeIPNotAllowed, []string{"unmatched ip", "ip whitelist", "ip allowlist", "not in the ip", "ip address is not", "ip not allowed", "whitelist", "10010", "50110"}},
	{errCodeClockSkew, []string{"code=-1021", "-1021", "recvwindow", "timestamp for this request", "request expired", "10002"}},
	{errCodeInvalidCredentials, []string{
		"code=-2014", "-2014", "code=-1022", "-1022", "invalid api", "api key format invalid", "api-key format",
		"invalid signature", "signature for this request", "invalid sign", "apikey", "api key does not exist",
		"api key not found", "key expired", "10003", "10004", "50111", "50113", "unauthorized", "401",
		"invalid passphrase", "passphrase",
	}},
	{errCodeAgentNotApproved, []string{"agent", "builder fee", "not approved"}},
	{errCodePermissionDenied, []string{"permission", "forbidden", "not authorized", "no access", "10005", "403"}},
	{errCodeInsufficientMargin, []string{
		"insufficient", "margin is insufficient", "-2019", "110007", "110004", "51008", "balance not enough",
		"not enough balance", "available balance",
	}},
	{errCodeRateLimited, []string{"429", "too many", "-1003", "rate limit", "10006"}},
	{errCodeTimeout, []string{"timeout", "timed out", "deadline exceeded"}},
	{errCodeNetwork, []string{"connection refused", "no such host", "eof", "tls", "connection reset", "network is unreachable", "dial tcp"}},
}

var aiErrorRules = []errorRule{
	{errCodeInvalidCredentials, []string{"401", "invalid api key", "incorrect api key", "invalid_api_key", "authentication", "unauthorized", "api key not valid", "permission_denied"}},
	{errCodeAIQuota, []string{"402", "insufficient", "quota", "balance", "billing", "credit", "exceeded your current"}},
	{errCodeAIModelNotFound, []string{"404", "model not found", "model_not_found", "does not exist", "no such model", "unknown model"}},
	{errCodeRateLimited, []string{"429", "rate limit", "too many"}},
	{errCodeTimeout, []string{"timeout", "timed out", "deadline exceeded"}},
	{errCodeNetwork, []string{"connection refused", "no such host", "eof", "tls", "connection reset", "dial tcp"}},
}

var digitsBoundary = regexp.MustCompile(`^-?\d+$`)

func matchNeedle(low, needle string) bool {
	if !digitsBoundary.MatchString(needle) {
		return strings.Contains(low, needle)
	}
	for i := 0; ; {
		j := strings.Index(low[i:], needle)
		if j < 0 {
			return false
		}
		start := i + j
		end := start + len(needle)
		beforeOK := start == 0 || !isDigitOrDash(low[start-1])
		afterOK := end == len(low) || !isDigit(low[end])
		if beforeOK && afterOK {
			return true
		}
		i = start + 1
	}
}

func isDigit(b byte) bool       { return b >= '0' && b <= '9' }
func isDigitOrDash(b byte) bool { return isDigit(b) || b == '-' }

func classifyWith(rules []errorRule, msg string) string {
	low := strings.ToLower(strings.TrimSpace(msg))
	if low == "" {
		return ""
	}
	for _, r := range rules {
		for _, n := range r.needles {
			if matchNeedle(low, n) {
				return r.code
			}
		}
	}
	return ""
}

// classifyExchangeError maps a venue / transport error to an attribution code.
func classifyExchangeError(msg string) string {
	if code := classifyWith(exchangeErrorRules, msg); code != "" {
		return code
	}
	return errCodeUnavailable
}

// classifyAIError maps an AI provider error to an attribution code.
func classifyAIError(msg string) string {
	if code := classifyWith(aiErrorRules, msg); code != "" {
		return code
	}
	return errCodeUnavailable
}

// classifyRuntimeError picks the AI or exchange rule set for an Autopilot
// runtime / load failure based on where the message says it came from.
func classifyRuntimeError(msg string) string {
	if isAIRuntimeError(msg) {
		return classifyAIError(msg)
	}
	return classifyExchangeError(msg)
}

// isAIRuntimeError reports whether a runtime failure came from the AI call.
func isAIRuntimeError(msg string) bool {
	low := strings.ToLower(msg)
	return strings.Contains(low, "ai decision") || strings.Contains(low, "ai call") ||
		strings.Contains(low, "ai connection") || strings.Contains(low, "ai model") ||
		strings.Contains(low, "request ai")
}

// aiErrorHint is the English fix text for AI provider test failures.
func aiErrorHint(code string) string {
	switch code {
	case errCodeInvalidCredentials:
		return "The AI provider rejected the API key. Create a new key in the provider console and paste it again."
	case errCodeNetwork, errCodeTimeout:
		return "The AI endpoint was unreachable. Check the Base URL and the server network / proxy."
	}
	return runtimeErrorHint(code)
}

// runtimeErrorHint covers both AI and exchange codes.
func runtimeErrorHint(code string) string {
	switch code {
	case errCodeAIQuota:
		return "The AI provider rejected the call for quota or balance. Top up the provider account or switch the Autopilot model."
	case errCodeAIModelNotFound:
		return "The configured model name does not exist at this provider. Clear the custom model name to use the default."
	}
	return exchangeErrorHint(code)
}

// exchangeErrorHint is the English fix for an attribution code (web localizes).
func exchangeErrorHint(code string) string {
	switch code {
	case errCodeKeyOrIP:
		return "The exchange rejected the key, the server IP, or the key's permissions. Check the key, add this server IP to the allowlist, and enable futures trading."
	case errCodeIPNotAllowed:
		return "Add this server's public IP to the API key allowlist (Settings → Account), then test again."
	case errCodeInvalidCredentials:
		return "The API key, secret or passphrase is wrong or expired. Create a new key and paste it again."
	case errCodePermissionDenied:
		return "The key lacks the needed permission. Enable read + futures trading (keep withdrawals off)."
	case errCodeInsufficientMargin:
		return "Available margin is too low. Transfer USDT/USDC into the futures account or reduce position size."
	case errCodeRateLimited:
		return "The exchange is rate limiting this key. Wait a minute and retry."
	case errCodeClockSkew:
		return "Server clock is out of sync with the exchange. Sync system time (NTP) and retry."
	case errCodeTimeout:
		return "The exchange did not answer in time. Check the network or proxy, then retry."
	case errCodeNetwork:
		return "Cannot reach the exchange from this server. Check DNS, proxy or firewall."
	case errCodeTestnetMismatch:
		return "This venue has no testnet in Strand. Turn testnet off or pick Binance / Bybit / OKX / Hyperliquid."
	case errCodeAgentNotApproved:
		return "Wallet agent or builder fee is not approved. Reconnect the wallet and approve both."
	default:
		return ""
	}
}

// enrichStatusAttribution attaches structured cause codes and hints to a
// trader status map so FailureAttributionPanel and callers can render
// actionable fix steps without re-parsing raw error strings.
func enrichStatusAttribution(st map[string]any) map[string]any {
	if st == nil {
		return nil
	}
	if msg, _ := st["last_runtime_error"].(string); msg != "" {
		code := classifyRuntimeError(msg)
		st["last_runtime_error_code"] = code
		hint := runtimeErrorHint(code)
		if isAIRuntimeError(msg) {
			st["last_runtime_error_source"] = "ai"
			hint = aiErrorHint(code)
		} else {
			st["last_runtime_error_source"] = "exchange"
		}
		if hint != "" {
			st["last_runtime_error_hint"] = hint
		}
	}
	if msg, _ := st["last_order_error"].(string); msg != "" {
		code := classifyExchangeError(msg)
		st["last_order_error_code"] = code
		if hint := exchangeErrorHint(code); hint != "" {
			st["last_order_error_hint"] = hint
		}
	}
	if msg, _ := st["last_ai_error"].(string); msg != "" {
		code := classifyAIError(msg)
		st["last_ai_error_code"] = code
		if hint := aiErrorHint(code); hint != "" {
			st["last_ai_error_hint"] = hint
		}
	}
	if msg, _ := st["trading_error"].(string); msg != "" {
		code := classifyExchangeError(msg)
		st["trading_error_code"] = code
		if hint := exchangeErrorHint(code); hint != "" {
			st["trading_error_hint"] = hint
		}
	}
	return st
}

