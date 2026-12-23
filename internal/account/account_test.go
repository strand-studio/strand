package account

import (
	"path/filepath"
	"testing"
	"time"

	"strand/internal/store"
)

func testStore(t *testing.T) *store.Store {
	t.Helper()
	st, err := store.New(filepath.Join(t.TempDir(), "account.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	return st
}

func TestRegisterAndReset(t *testing.T) {
	st := testStore(t)

	user, err := Register(st, "Trader@Example.com", "secret12")
	if err != nil {
		t.Fatalf("register: %v", err)
	}
	if user.Email != "trader@example.com" {
		t.Fatalf("email = %s", user.Email)
	}

	if _, err := Register(st, "trader@example.com", "secret12"); err != ErrEmailTaken {
		t.Fatalf("duplicate register err = %v", err)
	}

	code, issued, err := IssueReset(st, "trader@example.com")
	if err != nil || !issued || len(code) != 8 {
		t.Fatalf("issue reset: code=%q issued=%v err=%v", code, issued, err)
	}

	if err := CompleteReset(st, "trader@example.com", "WRONGCOD", "newpass1"); err != ErrInvalidReset {
		t.Fatalf("wrong code err = %v", err)
	}
	if err := CompleteReset(st, "trader@example.com", code, "newpass1"); err != nil {
		t.Fatalf("complete reset: %v", err)
	}
	if err := CompleteReset(st, "trader@example.com", code, "another1"); err != ErrInvalidReset {
		t.Fatalf("reuse code err = %v", err)
	}

	if err := SetPassword(st, "trader@example.com", "cli-pass"); err != nil {
		t.Fatalf("set password: %v", err)
	}

	missing, issued, err := IssueReset(st, "nobody@example.com")
	if err != nil || issued || missing != "" {
		t.Fatalf("unknown email should not issue: code=%q issued=%v err=%v", missing, issued, err)
	}
}

func TestExpiredReset(t *testing.T) {
	st := testStore(t)
	if _, err := Register(st, "expire@example.com", "secret12"); err != nil {
		t.Fatal(err)
	}
	code, issued, err := IssueReset(st, "expire@example.com")
	if err != nil || !issued {
		t.Fatalf("issue: %v issued=%v", err, issued)
	}
	reset, err := st.User().GetPasswordReset("expire@example.com")
	if err != nil || reset == nil {
		t.Fatal("missing reset row")
	}
	reset.ExpiresAt = time.Now().UTC().Add(-time.Minute)
	if err := st.User().SavePasswordReset(reset); err != nil {
		t.Fatal(err)
	}
	if err := CompleteReset(st, "expire@example.com", code, "newpass1"); err != ErrInvalidReset {
		t.Fatalf("expired err = %v", err)
	}
}
