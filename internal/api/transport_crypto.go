package api

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	transportKeyFile   = "transport_rsa.pem"
	transportMaxSkew   = 5 * time.Minute
	transportMaxBody   = 1 << 20
	transportPurpose   = "sensitive_data_encryption"
	transportKeyBits   = 2048
	transportKeyFileRW = 0o600
)

// transportCrypto decrypts the browser's RSA-OAEP(SHA-256) wrapped AES-256-GCM
// envelopes (see web/src/lib/crypto.ts).
type transportCrypto struct {
	priv   *rsa.PrivateKey
	pubPEM string
}

type transportEnvelope struct {
	WrappedKey string `json:"wrappedKey"`
	IV         string `json:"iv"`
	Ciphertext string `json:"ciphertext"`
	AAD        string `json:"aad"`
	TS         int64  `json:"ts"`
}

// loadTransportCrypto reads the server key from dataDir, creating it on first
// use. An empty dataDir keeps the key in memory only.
func loadTransportCrypto(dataDir string) (*transportCrypto, error) {
	var priv *rsa.PrivateKey
	path := ""
	if strings.TrimSpace(dataDir) != "" {
		path = filepath.Join(dataDir, transportKeyFile)
		if raw, err := os.ReadFile(path); err == nil {
			block, _ := pem.Decode(raw)
			if block == nil {
				return nil, fmt.Errorf("%s: invalid PEM", path)
			}
			key, err := x509.ParsePKCS1PrivateKey(block.Bytes)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", path, err)
			}
			priv = key
		} else if !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
	}
	if priv == nil {
		key, err := rsa.GenerateKey(rand.Reader, transportKeyBits)
		if err != nil {
			return nil, err
		}
		priv = key
		if path != "" {
			if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
				return nil, err
			}
			out := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(priv)})
			if err := os.WriteFile(path, out, transportKeyFileRW); err != nil {
				return nil, err
			}
		}
	}
	der, err := x509.MarshalPKIXPublicKey(&priv.PublicKey)
	if err != nil {
		return nil, err
	}
	return &transportCrypto{
		priv:   priv,
		pubPEM: string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})),
	}, nil
}

func b64url(s string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
}

func (tc *transportCrypto) decrypt(env transportEnvelope, now time.Time) ([]byte, error) {
	if env.TS == 0 {
		return nil, errors.New("missing timestamp")
	}
	if d := now.Sub(time.Unix(env.TS, 0)); d > transportMaxSkew || d < -transportMaxSkew {
		return nil, errors.New("payload expired")
	}
	wrapped, err := b64url(env.WrappedKey)
	if err != nil {
		return nil, errors.New("bad wrappedKey")
	}
	iv, err := b64url(env.IV)
	if err != nil {
		return nil, errors.New("bad iv")
	}
	ct, err := b64url(env.Ciphertext)
	if err != nil {
		return nil, errors.New("bad ciphertext")
	}
	var aad []byte
	if env.AAD != "" {
		if aad, err = b64url(env.AAD); err != nil {
			return nil, errors.New("bad aad")
		}
		var meta struct {
			TS      int64  `json:"ts"`
			Purpose string `json:"purpose"`
		}
		if json.Unmarshal(aad, &meta) != nil || meta.TS != env.TS || meta.Purpose != transportPurpose {
			return nil, errors.New("aad mismatch")
		}
	}
	key, err := rsa.DecryptOAEP(sha256.New(), rand.Reader, tc.priv, wrapped, nil)
	if err != nil || len(key) != 32 {
		return nil, errors.New("cannot unwrap key")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(iv) != gcm.NonceSize() {
		return nil, errors.New("bad iv length")
	}
	plain, err := gcm.Open(nil, iv, ct, aad)
	if err != nil {
		return nil, errors.New("decryption failed")
	}
	return plain, nil
}

// transportDecryptMiddleware swaps an encrypted envelope body for its
// plaintext JSON. Plain JSON bodies pass through unchanged.
func (s *Service) transportDecryptMiddleware(c *gin.Context) {
	tc := s.transport
	if tc == nil || c.Request.Body == nil {
		c.Next()
		return
	}
	raw, err := io.ReadAll(io.LimitReader(c.Request.Body, transportMaxBody))
	_ = c.Request.Body.Close()
	if err != nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "read body: " + err.Error()})
		c.Abort()
		return
	}
	var env transportEnvelope
	if json.Unmarshal(raw, &env) == nil && env.WrappedKey != "" && env.Ciphertext != "" {
		plain, err := tc.decrypt(env, time.Now())
		if err != nil {
			writeJSON(c, http.StatusBadRequest, gin.H{
				"error": "encrypted payload rejected: " + err.Error(), "error_key": "crypto.payload_rejected",
			})
			c.Abort()
			return
		}
		raw = plain
	}
	c.Request.Body = io.NopCloser(bytes.NewReader(raw))
	c.Request.ContentLength = int64(len(raw))
	c.Next()
}

func (s *Service) consoleCryptoPublicKey(c *gin.Context) {
	if s.transport == nil {
		writeJSON(c, http.StatusOK, gin.H{"transport_encryption": false, "public_key": ""})
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"transport_encryption": true, "public_key": s.transport.pubPEM})
}
