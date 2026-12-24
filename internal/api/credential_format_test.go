package api

import (
	"strings"
	"testing"
)

const (
	testAddrA = "0x1111111111111111111111111111111111111111"
	testAddrB = "0x2222222222222222222222222222222222222222"
)

func TestValidateAsterCredentials(t *testing.T) {
	key := strings.Repeat("ab", 32)
	ok := exchangeCredentialInput{AsterUser: testAddrA, AsterSigner: testAddrB, AsterPrivateKey: "0x" + key}
	if err := validateAsterCredentials(ok); err != nil {
		t.Fatalf("valid aster: %v", err)
	}
	bad := []exchangeCredentialInput{
		{AsterSigner: testAddrB, AsterPrivateKey: key},
		{AsterUser: "0x123", AsterSigner: testAddrB, AsterPrivateKey: key},
		{AsterUser: testAddrA, AsterSigner: testAddrA, AsterPrivateKey: key},
		{AsterUser: testAddrA, AsterSigner: testAddrB, AsterPrivateKey: key[:60]},
		{AsterUser: testAddrA, AsterSigner: testAddrB, AsterPrivateKey: strings.Repeat("zz", 32)},
		{AsterUser: testAddrA, AsterSigner: testAddrB, AsterPrivateKey: key, Testnet: true},
	}
	for i, in := range bad {
		err := validateAsterCredentials(in)
		if err == nil {
			t.Fatalf("case %d should fail", i)
		}
		if in.AsterPrivateKey != "" && strings.Contains(err.Error(), in.AsterPrivateKey) {
			t.Fatalf("case %d echoed the private key", i)
		}
	}
}

func TestValidateLighterCredentials(t *testing.T) {
	key := strings.Repeat("cd", 40)
	ok := exchangeCredentialInput{LighterWalletAddr: testAddrA, LighterAPIKeyPrivateKey: key, LighterAPIKeyIndex: 3}
	if err := validateLighterCredentials(ok); err != nil {
		t.Fatalf("valid lighter: %v", err)
	}
	bad := []exchangeCredentialInput{
		{LighterAPIKeyPrivateKey: key},
		{LighterWalletAddr: "wallet", LighterAPIKeyPrivateKey: key},
		{LighterWalletAddr: testAddrA, LighterAPIKeyPrivateKey: strings.Repeat("cd", 32)},
		{LighterWalletAddr: testAddrA, LighterAPIKeyPrivateKey: key, LighterAPIKeyIndex: 256},
		{LighterWalletAddr: testAddrA, LighterAPIKeyPrivateKey: key, Testnet: true},
	}
	for i, in := range bad {
		if err := validateLighterCredentials(in); err == nil {
			t.Fatalf("case %d should fail", i)
		}
	}
}
