package api

import (
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"

	"github.com/ethereum/go-ethereum/crypto"
	"github.com/gin-gonic/gin"
)

const (
	hyperliquidBuilder             = "0x891dc6f05ad47a3c1a05da55e7a7517971faaf0d"
	hyperliquidBuilderFeeTenthsBps = "50" // 5 bps
)

func normalizePrivateKeyHex(raw string) (string, error) {
	key := strings.TrimSpace(raw)
	if key == "" {
		return "", fmt.Errorf("private_key required")
	}
	if strings.HasPrefix(strings.ToLower(key), "0x") {
		key = key[2:]
	}
	if len(key) != 64 {
		return "", fmt.Errorf("private key must be 32 bytes hex")
	}
	if _, err := hex.DecodeString(key); err != nil {
		return "", fmt.Errorf("invalid private key hex")
	}
	return "0x" + strings.ToLower(key), nil
}

func addressFromPrivateKey(privateKeyHex string) (string, error) {
	normalized, err := normalizePrivateKeyHex(privateKeyHex)
	if err != nil {
		return "", err
	}
	pk, err := crypto.HexToECDSA(strings.TrimPrefix(normalized, "0x"))
	if err != nil {
		return "", fmt.Errorf("invalid private key")
	}
	return crypto.PubkeyToAddress(pk.PublicKey).Hex(), nil
}

func (s *Service) consoleWalletGenerate(c *gin.Context) {
	pk, err := crypto.GenerateKey()
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	priv := hex.EncodeToString(crypto.FromECDSA(pk))
	addr := crypto.PubkeyToAddress(pk.PublicKey).Hex()
	writeJSON(c, http.StatusOK, gin.H{
		"address":     addr,
		"private_key": "0x" + priv,
	})
}

func (s *Service) consoleHyperliquidConnectConfig(c *gin.Context) {
	writeJSON(c, http.StatusOK, gin.H{
		"builderAddress":   hyperliquidBuilder,
		"builderMaxFee":    hyperliquidBuilderFeeTenthsBps,
		"chain":            "Mainnet",
		"signatureChainId": "0xa4b1",
	})
}
