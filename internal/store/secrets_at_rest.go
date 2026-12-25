package store

import (
	"fmt"
	"strings"

	"strand/internal/crypto"
	"strand/internal/logger"

	"gorm.io/gorm"
)

// secretColumns lists every column backed by crypto.EncryptedString.
var secretColumns = map[string][]string{
	"ai_models":          {"api_key"},
	"exchanges":          {"api_key", "secret_key", "passphrase", "aster_private_key", "lighter_private_key", "lighter_api_key_private_key"},
	"messaging_channels": {"credentials"},
	"telegram_configs":   {"bot_token"},
	"notify_channels":    {"bot_token", "webhook_url"},
}

// EnableSecretEncryption loads (or creates) the at-rest key for dataDir and
// registers it for crypto.EncryptedString. Call before opening the store.
func EnableSecretEncryption(dataDir string) error {
	key, source, created, err := crypto.LoadOrCreateDataKey(dataDir)
	if err != nil {
		return fmt.Errorf("load data encryption key: %w", err)
	}
	cs, err := crypto.NewStorageCryptoService(key)
	if err != nil {
		return err
	}
	crypto.SetGlobalCryptoService(cs)
	if created {
		logger.Warnf("🔐 Generated data encryption key at %s — back it up with the database; without it stored API keys cannot be decrypted", source)
	}
	return nil
}

// OpenWithEncryption enables at-rest secret encryption, opens the store and
// encrypts any secrets that were saved in plaintext by older versions.
func OpenWithEncryption(cfg DBConfig, dataDir string) (*Store, error) {
	if err := EnableSecretEncryption(dataDir); err != nil {
		return nil, err
	}
	st, err := NewWithConfig(cfg)
	if err != nil {
		return nil, err
	}
	n, err := st.EncryptPlaintextSecrets()
	if err != nil {
		st.Close()
		return nil, err
	}
	if n > 0 {
		logger.Infof("🔐 Encrypted %d stored secret value(s) that were saved in plaintext", n)
	}
	return st, nil
}

// EncryptPlaintextSecrets verifies the loaded key can read existing
// ciphertext, then re-saves plaintext secrets encrypted in one transaction.
// It returns how many values were encrypted.
func (s *Store) EncryptPlaintextSecrets() (int, error) {
	cs := crypto.GlobalCryptoService()
	if cs == nil || !cs.HasDataKey() {
		return 0, nil
	}
	total := 0
	err := s.gdb.Transaction(func(tx *gorm.DB) error {
		for table, cols := range secretColumns {
			if !tx.Migrator().HasTable(table) {
				continue
			}
			for _, col := range cols {
				if !tx.Migrator().HasColumn(table, col) {
					continue
				}
				var rows []struct {
					ID    string
					Value string
				}
				if err := tx.Table(table).
					Select(fmt.Sprintf("CAST(id AS TEXT) AS id, %s AS value", col)).
					Where(fmt.Sprintf("%s IS NOT NULL AND %s <> ''", col, col)).
					Scan(&rows).Error; err != nil {
					return fmt.Errorf("scan %s.%s: %w", table, col, err)
				}
				for _, row := range rows {
					if crypto.IsEncryptedStorageValue(row.Value) {
						if _, err := cs.DecryptFromStorage(row.Value); err != nil {
							return fmt.Errorf("%w (%s.%s): restore the original %s / DATA_ENCRYPTION_KEY", crypto.ErrDataKeyMismatch, table, col, crypto.DataKeyFile)
						}
						continue
					}
					if strings.TrimSpace(row.Value) == "" {
						continue
					}
					if err := tx.Table(table).Where("id = ?", row.ID).
						Update(col, crypto.EncryptedString(row.Value)).Error; err != nil {
						return fmt.Errorf("encrypt %s.%s: %w", table, col, err)
					}
					total++
				}
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return total, nil
}
