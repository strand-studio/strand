package api

import (
	"fmt"
	"regexp"
	"strings"
)

// Format checks for wallet-style exchanges. Messages name the field and the
// expected shape and never echo the submitted value.

var (
	evmAddressRe = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)
	hexRe        = regexp.MustCompile(`^[0-9a-fA-F]+$`)
)

func isEVMAddress(s string) bool { return evmAddressRe.MatchString(strings.TrimSpace(s)) }

// hexLen returns the hex digit count after an optional 0x prefix, or -1 when
// the value contains non-hex characters.
func hexLen(s string) int {
	s = strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(s), "0x"), "0X")
	if s == "" {
		return 0
	}
	if !hexRe.MatchString(s) {
		return -1
	}
	return len(s)
}

func validateAsterCredentials(in exchangeCredentialInput) error {
	var missing []string
	if strings.TrimSpace(in.AsterUser) == "" {
		missing = append(missing, "main wallet address (user)")
	}
	if strings.TrimSpace(in.AsterSigner) == "" {
		missing = append(missing, "API wallet address (signer)")
	}
	if strings.TrimSpace(in.AsterPrivateKey) == "" {
		missing = append(missing, "API wallet private key")
	}
	if len(missing) > 0 {
		return fmt.Errorf("Aster %s required", strings.Join(missing, ", "))
	}
	if !isEVMAddress(in.AsterUser) {
		return fmt.Errorf("Aster main wallet address must be 0x followed by 40 hex characters")
	}
	if !isEVMAddress(in.AsterSigner) {
		return fmt.Errorf("Aster API wallet (signer) address must be 0x followed by 40 hex characters")
	}
	if strings.EqualFold(strings.TrimSpace(in.AsterUser), strings.TrimSpace(in.AsterSigner)) {
		return fmt.Errorf("Aster signer must be the API wallet created at asterdex.com, not the main wallet")
	}
	if n := hexLen(in.AsterPrivateKey); n != 64 {
		return fmt.Errorf("Aster API wallet private key must be 64 hex characters (optional 0x prefix)")
	}
	if in.Testnet {
		return fmt.Errorf("Aster has no testnet; switch the account to Mainnet")
	}
	return nil
}

func validateLighterCredentials(in exchangeCredentialInput) error {
	if strings.TrimSpace(in.LighterWalletAddr) == "" {
		return fmt.Errorf("Lighter wallet address required")
	}
	if strings.TrimSpace(in.LighterAPIKeyPrivateKey) == "" {
		return fmt.Errorf("Lighter API key private key required")
	}
	if !isEVMAddress(in.LighterWalletAddr) {
		return fmt.Errorf("Lighter wallet address must be 0x followed by 40 hex characters")
	}
	if n := hexLen(in.LighterAPIKeyPrivateKey); n != 80 {
		return fmt.Errorf("Lighter API key private key must be 80 hex characters (40 bytes, from lighter.xyz → API Keys)")
	}
	if in.LighterAPIKeyIndex < 0 || in.LighterAPIKeyIndex > 255 {
		return fmt.Errorf("Lighter API key index must be between 0 and 255")
	}
	if in.Testnet {
		return fmt.Errorf("Lighter is mainnet only here; switch the account to Mainnet")
	}
	return nil
}
