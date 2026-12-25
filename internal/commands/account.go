package commands

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"strand/internal/account"
	"strand/internal/logger"
	"strand/internal/store"

	"github.com/urfave/cli/v2"
)

var RegisterCommand = &cli.Command{
	Name:        "register",
	Usage:       "Create a local Strand account",
	Description: "Writes the account to the local database. The same account can also be created from the login page.",
	Flags: []cli.Flag{
		&cli.StringFlag{Name: "email", Required: true, Usage: "Account email"},
		&cli.StringFlag{Name: "password", Required: true, Usage: "Account password (at least 6 characters)"},
	},
	Action: registerAction,
}

var ResetPasswordCommand = &cli.Command{
	Name:  "reset-password",
	Usage: "Recover a local account password",
	Description: "With --password, sets a new password immediately.\n" +
		"Without --password, prints a 15-minute reset code for the /reset-password page.",
	Flags: []cli.Flag{
		&cli.StringFlag{Name: "email", Required: true, Usage: "Account email"},
		&cli.StringFlag{Name: "password", Usage: "New password (omit to print a reset code)"},
	},
	Action: resetPasswordAction,
}

func registerAction(c *cli.Context) error {
	st, err := openAccountStore(c)
	if err != nil {
		return finish("", err)
	}
	defer st.Close()

	user, err := account.Register(st, c.String("email"), c.String("password"))
	if err != nil {
		return finish("", err)
	}
	return finish(fmt.Sprintf("registered %s", user.Email), nil)
}

func resetPasswordAction(c *cli.Context) error {
	st, err := openAccountStore(c)
	if err != nil {
		return finish("", err)
	}
	defer st.Close()

	email := account.NormalizeEmail(c.String("email"))
	password := c.String("password")
	if strings.TrimSpace(password) != "" {
		if err := account.SetPassword(st, email, password); err != nil {
			return finish("", err)
		}
		return finish(fmt.Sprintf("password updated for %s", email), nil)
	}

	code, issued, err := account.IssueReset(st, email)
	if err != nil {
		return finish("", err)
	}
	if !issued {
		return finish("", account.ErrUserNotFound)
	}
	logger.Infof("password reset code issued via CLI for %s", email)
	return finish(fmt.Sprintf("reset code for %s: %s\nvalid for 15 minutes. Enter it on /reset-password, or rerun with --password.", email, code), nil)
}

func openAccountStore(c *cli.Context) (*store.Store, error) {
	cfg, err := loadSettings(c)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(cfg.Data.Dir, 0o755); err != nil {
		return nil, err
	}
	dbCfg := store.DBConfig{
		Type:     store.DBType(cfg.Database.Type),
		Path:     cfg.Database.Path,
		Host:     cfg.Database.Host,
		Port:     cfg.Database.Port,
		User:     cfg.Database.User,
		Password: cfg.Database.Password,
		DBName:   cfg.Database.Name,
		SSLMode:  cfg.Database.SSLMode,
	}
	if dbCfg.Type == store.DBTypeSQLite {
		if err := os.MkdirAll(filepath.Dir(dbCfg.Path), 0o755); err != nil {
			return nil, err
		}
	}
	return store.OpenWithEncryption(dbCfg, cfg.Data.Dir)
}
