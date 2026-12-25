package store

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"strand/internal/crypto"
)

func TestOpenWithEncryptionMigratesPlaintextSecrets(t *testing.T) {
	t.Setenv(crypto.EnvDataEncryptionKey, "")
	defer crypto.SetGlobalCryptoService(nil)

	dir := t.TempDir()
	dbPath := filepath.Join(dir, "data.db")

	// Older versions wrote secrets in plaintext.
	crypto.SetGlobalCryptoService(nil)
	legacy, err := New(dbPath)
	if err != nil {
		t.Fatalf("open legacy store: %v", err)
	}
	if err := legacy.gdb.Exec(`INSERT INTO ai_models(id,user_id,name,provider,enabled,api_key) VALUES('m1','u1','m','openai',1,'sk-plain-123')`).Error; err != nil {
		t.Fatalf("seed model: %v", err)
	}
	if err := legacy.gdb.Exec(`INSERT INTO exchanges(id,exchange_type,account_name,user_id,name,type,api_key,secret_key) VALUES('e1','binance','a','u1','b','cex','key-plain','secret-plain')`).Error; err != nil {
		t.Fatalf("seed exchange: %v", err)
	}
	legacy.Close()

	cfg := DBConfig{Type: DBTypeSQLite, Path: dbPath}
	st, err := OpenWithEncryption(cfg, dir)
	if err != nil {
		t.Fatalf("open with encryption: %v", err)
	}

	info, err := os.Stat(filepath.Join(dir, crypto.DataKeyFile))
	if err != nil {
		t.Fatalf("data key file: %v", err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("data key perms = %v, want 0600", info.Mode().Perm())
	}

	var raw struct{ APIKey, SecretKey string }
	st.gdb.Raw(`SELECT api_key, secret_key FROM exchanges WHERE id='e1'`).Scan(&raw)
	if !strings.HasPrefix(raw.APIKey, "ENC:v1:") || !strings.HasPrefix(raw.SecretKey, "ENC:v1:") {
		t.Fatalf("exchange secrets not encrypted at rest: %+v", raw)
	}
	var rawModel string
	st.gdb.Raw(`SELECT api_key FROM ai_models WHERE id='m1'`).Scan(&rawModel)
	if !strings.HasPrefix(rawModel, "ENC:v1:") {
		t.Fatalf("model key not encrypted at rest: %q", rawModel)
	}

	ex, err := st.Exchange().GetByID("u1", "e1")
	if err != nil || string(ex.APIKey) != "key-plain" || string(ex.SecretKey) != "secret-plain" {
		t.Fatalf("decrypted exchange mismatch: %v %+v", err, ex)
	}
	if n, err := st.EncryptPlaintextSecrets(); err != nil || n != 0 {
		t.Fatalf("second migration should be a no-op, got %d / %v", n, err)
	}
	st.Close()

	// A different key must refuse to open instead of handing ciphertext to exchanges.
	if err := os.WriteFile(filepath.Join(dir, crypto.DataKeyFile), []byte("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n"), 0o600); err != nil {
		t.Fatalf("rewrite key: %v", err)
	}
	if _, err := OpenWithEncryption(cfg, dir); !errors.Is(err, crypto.ErrDataKeyMismatch) {
		t.Fatalf("expected ErrDataKeyMismatch, got %v", err)
	}
}
