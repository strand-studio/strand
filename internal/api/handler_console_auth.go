package api

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"strings"
	"time"

	"strand/internal/account"
	"strand/internal/auth"
	"strand/internal/logger"

	"github.com/gin-gonic/gin"
)

func (s *Service) consoleMe(c *gin.Context) {
	userID := currentUserID(c)
	if userID == "" {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	writeJSON(c, http.StatusOK, gin.H{
		"user_id":  userID,
		"is_admin": s.isAdmin(userID),
	})
}

func (s *Service) consoleConfig(c *gin.Context) {
	st := s.eng.Store()
	initialized := false
	if st != nil {
		if n, err := st.User().Count(); err == nil {
			initialized = n > 0
		}
	}
	writeJSON(c, http.StatusOK, gin.H{
		"initialized": initialized,
		"beta_mode":   false,
	})
}

func (s *Service) consoleCryptoConfig(c *gin.Context) {
	writeJSON(c, http.StatusOK, gin.H{
		"transport_encryption": s.transport != nil,
	})
}

type authBody struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	BetaCode string `json:"beta_code"`
	Lang     string `json:"lang"`
}

func (s *Service) consoleRegister(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	var body authBody
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	user, err := account.Register(st, body.Email, body.Password)
	if err != nil {
		switch {
		case errors.Is(err, account.ErrInvalidEmail), errors.Is(err, account.ErrInvalidPassword):
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "邮箱或密码无效（密码至少 6 位）"})
		case errors.Is(err, account.ErrEmailTaken):
			writeJSON(c, http.StatusConflict, gin.H{"error": "该邮箱已注册"})
		default:
			writeErr(c, http.StatusInternalServerError, err)
		}
		return
	}

	token, err := auth.GenerateJWT(user.ID, user.Email)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{
		"token":   token,
		"user_id": user.ID,
		"email":   user.Email,
		"message": "registered",
	})
}

func (s *Service) consoleLogin(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	var body authBody
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	email := strings.TrimSpace(strings.ToLower(body.Email))
	user, err := st.User().GetByEmail(email)
	if err != nil || user == nil {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "邮箱或密码错误"})
		return
	}
	if user.PasswordHash == "" || !auth.CheckPassword(body.Password, user.PasswordHash) {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "邮箱或密码错误"})
		return
	}
	token, err := auth.GenerateJWT(user.ID, user.Email)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{
		"token":   token,
		"user_id": user.ID,
		"email":   user.Email,
		"message": "ok",
	})
}

func (s *Service) consoleAdminLogin(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	var body struct {
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	_ = st.User().EnsureAdmin()
	admin, err := st.User().GetByID("admin")
	if err != nil || admin == nil {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "管理员不可用"})
		return
	}
	// Admin password: its own hash when set, otherwise the configured API token.
	// Without either, admin login stays closed.
	ok := false
	switch {
	case admin.PasswordHash != "":
		ok = auth.CheckPassword(body.Password, admin.PasswordHash)
	case strings.TrimSpace(s.apiToken) != "":
		ok = subtle.ConstantTimeCompare([]byte(body.Password), []byte(s.apiToken)) == 1
	}
	if !ok {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "管理员密码错误"})
		return
	}
	token, err := auth.GenerateJWT(admin.ID, admin.Email)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{
		"token":   token,
		"user_id": admin.ID,
		"email":   admin.Email,
	})
}

func (s *Service) consoleForgotPassword(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	var body struct {
		Email string `json:"email"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	email := account.NormalizeEmail(body.Email)
	if err := account.ValidateEmail(email); err != nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "邮箱无效"})
		return
	}
	code, issued, err := account.IssueReset(st, email)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	if issued {
		logger.Infof("password reset code for %s: %s (valid 15 minutes)", email, code)
	}
	writeJSON(c, http.StatusOK, gin.H{
		"ok":      true,
		"message": "If the account exists, a reset code was written to the Strand server log.",
	})
}

func (s *Service) consoleResetPassword(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	var body struct {
		Email       string `json:"email"`
		Code        string `json:"code"`
		NewPassword string `json:"new_password"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	if err := account.CompleteReset(st, body.Email, body.Code, body.NewPassword); err != nil {
		if errors.Is(err, account.ErrInvalidPassword) {
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "密码至少 6 位"})
			return
		}
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "重置码无效或已过期"})
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"ok": true, "message": "password reset"})
}

func (s *Service) consoleLogout(c *gin.Context) {
	tok := extractToken(c.Request)
	if tok != "" {
		auth.BlacklistToken(tok, time.Now().Add(24*time.Hour))
	}
	writeJSON(c, http.StatusOK, gin.H{"ok": true})
}

func (s *Service) consoleChangePassword(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	if userID == "" {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	var body struct {
		NewPassword     string `json:"new_password"`
		CurrentPassword string `json:"current_password"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	newPass := body.NewPassword
	if len(newPass) < 8 {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters"})
		return
	}
	user, err := st.User().GetByID(userID)
	if err != nil || user == nil {
		writeJSON(c, http.StatusUnauthorized, gin.H{"error": "user not found"})
		return
	}
	if user.PasswordHash != "" {
		if strings.TrimSpace(body.CurrentPassword) == "" {
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "current password is required"})
			return
		}
		if !auth.CheckPassword(body.CurrentPassword, user.PasswordHash) {
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "current password is incorrect"})
			return
		}
	}
	if user.PasswordHash != "" && auth.CheckPassword(newPass, user.PasswordHash) {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "new password must be different from the current password"})
		return
	}
	hash, err := auth.HashPassword(newPass)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	if err := st.User().UpdatePassword(userID, hash); err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"ok": true})
}
