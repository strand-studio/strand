package crypto

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// DataKeyFile holds the at-rest AES key when DATA_ENCRYPTION_KEY is not set.
// Losing it makes every stored API key / private key unreadable, so it must
// be backed up together with the database.
const DataKeyFile = "data_key"

// ErrDataKeyMismatch means the database holds secrets encrypted with a
// different key than the one currently loaded.
var ErrDataKeyMismatch = errors.New("data encryption key does not match the encrypted secrets in the database")

// NewStorageCryptoService returns a service that only performs at-rest
// encryption (EncryptForStorage / DecryptFromStorage).
func NewStorageCryptoService(dataKey []byte) (*CryptoService, error) {
	key, ok := normalizeAESKey(dataKey)
	if !ok {
		return nil, errors.New("empty data encryption key")
	}
	return &CryptoService{dataKey: key}, nil
}

// LoadOrCreateDataKey resolves the at-rest key: DATA_ENCRYPTION_KEY wins,
// otherwise <dataDir>/data_key is read, otherwise a new key is generated and
// written there with 0600 permissions. created reports a freshly generated key.
func LoadOrCreateDataKey(dataDir string) (key []byte, source string, created bool, err error) {
	if strings.TrimSpace(os.Getenv(EnvDataEncryptionKey)) != "" {
		key, err = loadDataKeyFromEnv()
		return key, EnvDataEncryptionKey, false, err
	}
	if strings.TrimSpace(dataDir) == "" {
		return nil, "", false, errors.New("data dir required to store the data encryption key")
	}
	path := filepath.Join(dataDir, DataKeyFile)
	if raw, readErr := os.ReadFile(path); readErr == nil {
		text := strings.TrimSpace(string(raw))
		decoded, ok := decodePossibleKey(text)
		if !ok {
			return nil, path, false, fmt.Errorf("%s: invalid key encoding", path)
		}
		return decoded, path, false, nil
	} else if !errors.Is(readErr, os.ErrNotExist) {
		return nil, path, false, readErr
	}

	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return nil, path, false, err
	}
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, path, false, err
	}
	encoded := base64.StdEncoding.EncodeToString(raw) + "\n"
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return nil, path, false, err
	}
	if _, err := f.WriteString(encoded); err != nil {
		f.Close()
		return nil, path, false, err
	}
	if err := f.Close(); err != nil {
		return nil, path, false, err
	}
	return raw, path, true, nil
}

// IsEncryptedStorageValue reports whether value carries the at-rest prefix.
func IsEncryptedStorageValue(value string) bool {
	return isEncryptedStorageValue(value)
}

// GlobalCryptoService returns the service used by EncryptedString, or nil.
func GlobalCryptoService() *CryptoService {
	return globalCryptoService
}
