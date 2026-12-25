package api

import (
	"net/http"
	"path/filepath"
	"strings"
	"testing"

	"strand/internal/auth"
	"strand/internal/crypto"
	"strand/internal/engine"
	"strand/internal/settings"
	"strand/internal/store"
)

func TestBackupRoundTripKeepsSecretsEncrypted(t *testing.T) {
	auth.SetJWTSecret("test-secret-backup-0123456789abcdef")
	prev := crypto.GlobalCryptoService()
	t.Cleanup(func() { crypto.SetGlobalCryptoService(prev) })

	dir := t.TempDir()
	st, err := store.OpenWithEncryption(store.DBConfig{Type: store.DBTypeSQLite, Path: filepath.Join(dir, "test.db")}, dir)
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	eng := engine.NewEngine(settings.Settings{})
	eng.UseStoreForTest(st)
	svc := NewService(eng, "test").(*Service)
	cfg := settings.Settings{}
	cfg.API.Token = "test-api-token"
	cfg.API.Mode = "test"
	cfg.Data.Dir = dir
	e := e2eClient{t: t, h: Handler(svc, cfg)}

	token, userID := e.register("backup@example.com")
	if err := st.AIModel().UpdateWithName(userID, "deepseek", "DeepSeek", true, "model-secret-key", "", ""); err != nil {
		t.Fatalf("model: %v", err)
	}
	if _, err := st.Exchange().Create(userID, "binance", "Main", true,
		"ex-key", "ex-secret", "", false, "", false, false, "", "", "", "", "", "", 0); err != nil {
		t.Fatalf("exchange: %v", err)
	}

	code, plain := e.do(http.MethodGet, "/api/backup/export", token, nil)
	if code != http.StatusOK {
		t.Fatalf("export: %d %v", code, plain)
	}
	if plain["include_secrets"] != false {
		t.Fatalf("default export should omit secrets: %v", plain["include_secrets"])
	}
	models, _ := plain["models"].([]any)
	if len(models) == 0 {
		t.Fatal("export missing models")
	}
	if row, _ := models[0].(map[string]any); row["apiKey"] != nil && row["apiKey"] != "" {
		t.Fatal("default export leaked a model key")
	}

	code, full := e.do(http.MethodGet, "/api/backup/export?include_secrets=1", token, nil)
	if code != http.StatusOK || full["include_secrets"] != true {
		t.Fatalf("secret export: %d %v", code, full)
	}
	secModels, _ := full["models"].([]any)
	gotKey := ""
	for _, item := range secModels {
		row, _ := item.(map[string]any)
		if key, _ := row["apiKey"].(string); key != "" {
			gotKey = key
			break
		}
	}
	if gotKey != "model-secret-key" {
		t.Fatalf("secret export did not decrypt the model key")
	}
	if strings.HasPrefix(gotKey, "ENC:v1:") {
		t.Fatal("secret export returned ciphertext")
	}
	secEx, _ := full["exchanges"].([]any)
	if len(secEx) == 0 {
		t.Fatal("secret export missing exchanges")
	}
	exRow, _ := secEx[0].(map[string]any)
	if exRow["apiKey"] != "ex-key" || exRow["secretKey"] != "ex-secret" {
		t.Fatal("secret export did not decrypt exchange credentials")
	}

	if err := st.AIModel().UpdateWithName(userID, "deepseek", "DeepSeek", true, "changed-key", "", ""); err != nil {
		t.Fatalf("rotate key: %v", err)
	}

	full["restore_secrets"] = true
	code, restored := e.do(http.MethodPost, "/api/backup/import", token, full)
	if code != http.StatusOK {
		t.Fatalf("import: %d %v", code, restored)
	}
	if restored["restored_models"] != float64(1) {
		t.Fatalf("restored_models: %v", restored)
	}
	savedModels, err := st.AIModel().List(userID)
	if err != nil {
		t.Fatal(err)
	}
	var saved *store.AIModel
	for _, model := range savedModels {
		if model != nil && model.Provider == "deepseek" && string(model.APIKey) == "model-secret-key" {
			saved = model
			break
		}
	}
	if saved == nil {
		t.Fatal("model key not restored")
	}

	var stored string
	if err := st.DB().QueryRow(`select api_key from ai_models where user_id = ? and id = ?`, userID, saved.ID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(stored, "ENC:v1:") {
		t.Fatal("restored model key was stored in plaintext")
	}
	var exStored string
	if err := st.DB().QueryRow(`select api_key from exchanges where user_id = ? order by created_at desc limit 1`, userID).Scan(&exStored); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(exStored, "ENC:v1:") {
		t.Fatal("restored exchange key was stored in plaintext")
	}
}
