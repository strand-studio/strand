// Package account implements local user registration and password recovery.
package account

import (
	"crypto/rand"
	"errors"
	"fmt"
	"strings"
	"time"

	"strand/internal/auth"
	"strand/internal/store"

	"github.com/google/uuid"
)

const (
	MinPasswordLen = 6
	ResetTTL       = 15 * time.Minute
	resetCodeLen   = 8
)

var (
	ErrInvalidEmail    = errors.New("invalid email")
	ErrInvalidPassword = errors.New("password must be at least 6 characters")
	ErrEmailTaken      = errors.New("email already registered")
	ErrUserNotFound    = errors.New("user not found")
	ErrInvalidReset    = errors.New("invalid or expired reset code")
)

var resetAlphabet = []byte("23456789ABCDEFGHJKLMNPQRSTUVWXYZ")

func NormalizeEmail(email string) string {
	return strings.TrimSpace(strings.ToLower(email))
}

func ValidateEmail(email string) error {
	email = NormalizeEmail(email)
	if email == "" || !strings.Contains(email, "@") || strings.HasPrefix(email, "@") || strings.HasSuffix(email, "@") {
		return ErrInvalidEmail
	}
	return nil
}

func ValidatePassword(password string) error {
	if len(password) < MinPasswordLen {
		return ErrInvalidPassword
	}
	return nil
}

func Register(st *store.Store, email, password string) (*store.User, error) {
	if st == nil {
		return nil, errors.New("store unavailable")
	}
	email = NormalizeEmail(email)
	if err := ValidateEmail(email); err != nil {
		return nil, err
	}
	if err := ValidatePassword(password); err != nil {
		return nil, err
	}
	if existing, _ := st.User().GetByEmail(email); existing != nil {
		return nil, ErrEmailTaken
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	user := &store.User{
		ID:           uuid.NewString(),
		Email:        email,
		PasswordHash: hash,
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	if err := st.User().Create(user); err != nil {
		return nil, err
	}
	_ = st.SetSystemConfig("initialized", "true")
	return user, nil
}

func SetPassword(st *store.Store, email, password string) error {
	if st == nil {
		return errors.New("store unavailable")
	}
	email = NormalizeEmail(email)
	if err := ValidateEmail(email); err != nil {
		return err
	}
	if err := ValidatePassword(password); err != nil {
		return err
	}
	user, err := st.User().GetByEmail(email)
	if err != nil || user == nil {
		return ErrUserNotFound
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return err
	}
	if err := st.User().UpdatePassword(user.ID, hash); err != nil {
		return err
	}
	_ = st.User().DeletePasswordReset(email)
	return nil
}

// IssueReset creates a one-time reset code for an existing account.
// issued is false when the email is unknown; callers that face the public
// internet should still return a generic success response.
func IssueReset(st *store.Store, email string) (code string, issued bool, err error) {
	if st == nil {
		return "", false, errors.New("store unavailable")
	}
	email = NormalizeEmail(email)
	if err := ValidateEmail(email); err != nil {
		return "", false, err
	}
	user, err := st.User().GetByEmail(email)
	if err != nil || user == nil {
		return "", false, nil
	}
	code, err = newResetCode()
	if err != nil {
		return "", false, err
	}
	hash, err := auth.HashPassword(code)
	if err != nil {
		return "", false, err
	}
	now := time.Now().UTC()
	if err := st.User().SavePasswordReset(&store.PasswordReset{
		Email:     email,
		CodeHash:  hash,
		ExpiresAt: now.Add(ResetTTL),
		CreatedAt: now,
	}); err != nil {
		return "", false, err
	}
	return code, true, nil
}

func CompleteReset(st *store.Store, email, code, newPassword string) error {
	if st == nil {
		return errors.New("store unavailable")
	}
	email = NormalizeEmail(email)
	code = strings.ToUpper(strings.TrimSpace(code))
	if err := ValidateEmail(email); err != nil {
		return ErrInvalidReset
	}
	if err := ValidatePassword(newPassword); err != nil {
		return err
	}
	if code == "" {
		return ErrInvalidReset
	}
	reset, err := st.User().GetPasswordReset(email)
	if err != nil || reset == nil {
		return ErrInvalidReset
	}
	if time.Now().UTC().After(reset.ExpiresAt) {
		_ = st.User().DeletePasswordReset(email)
		return ErrInvalidReset
	}
	if !auth.CheckPassword(code, reset.CodeHash) {
		return ErrInvalidReset
	}
	user, err := st.User().GetByEmail(email)
	if err != nil || user == nil {
		return ErrInvalidReset
	}
	hash, err := auth.HashPassword(newPassword)
	if err != nil {
		return err
	}
	if err := st.User().UpdatePassword(user.ID, hash); err != nil {
		return err
	}
	_ = st.User().DeletePasswordReset(email)
	return nil
}

func newResetCode() (string, error) {
	buf := make([]byte, resetCodeLen)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("generate reset code: %w", err)
	}
	out := make([]byte, resetCodeLen)
	for i, b := range buf {
		out[i] = resetAlphabet[int(b)%len(resetAlphabet)]
	}
	return string(out), nil
}
