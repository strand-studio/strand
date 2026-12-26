package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"strand/internal/logger"
	"strand/internal/store"
	"strand/internal/trader"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func (s *Service) traderInfoFromStore(tr *store.Trader, st *store.Store) gin.H {
	aiName := tr.AIModelID
	strategyName := ""
	if st != nil {
		if m, err := st.AIModel().Get(tr.UserID, tr.AIModelID); err == nil && m != nil {
			aiName = m.Name
			if aiName == "" {
				aiName = m.Provider
			}
		}
		if tr.StrategyID != "" {
			if strat, err := st.Strategy().Get(tr.UserID, tr.StrategyID); err == nil && strat != nil {
				strategyName = strat.Name
			}
		}
	}
	isRunning := tr.IsRunning
	var lastErr, lastErrAt, startupWarning, startupErrorKey string
	var scanInterval string
	if tm := s.eng.Traders(); tm != nil {
		if loadErr := tm.GetLoadError(tr.ID); loadErr != nil {
			startupWarning = loadErr.Error()
			lastErr = loadErr.Error()
			startupErrorKey = traderLoadErrorKey(loadErr)
		}
		if at, err := tm.GetTrader(tr.ID); err == nil && at != nil {
			stMap := at.GetStatus()
			if v, ok := stMap["is_running"].(bool); ok {
				isRunning = v
			}
			if v, ok := stMap["ai_model"].(string); ok && v != "" {
				aiName = v
			}
			if v, ok := stMap["last_runtime_error"].(string); ok && v != "" {
				lastErr = v
			}
			if v, ok := stMap["last_runtime_error_at"].(string); ok && v != "" {
				lastErrAt = v
			}
			if v, ok := stMap["scan_interval"].(string); ok && v != "" {
				scanInterval = v
			}
		}
	}
	out := gin.H{
		"trader_id":              tr.ID,
		"trader_name":            tr.Name,
		"ai_model":               aiName,
		"exchange_id":            tr.ExchangeID,
		"is_running":             isRunning,
		"show_in_competition":    tr.ShowInCompetition,
		"leaderboard_alias":      tr.LeaderboardAlias,
		"leaderboard_anonymous":  tr.LeaderboardAnonymous,
		"strategy_id":            tr.StrategyID,
		"strategy_name":          strategyName,
		"custom_prompt":          tr.CustomPrompt,
		"use_ai500":              tr.UseAI500,
		"use_oi_top":             tr.UseOITop,
		"system_prompt_template": tr.SystemPromptTemplate,
		"scan_interval_minutes":  tr.ScanIntervalMinutes,
	}
	if scanInterval != "" {
		out["scan_interval"] = scanInterval
	}
	if lastErr != "" {
		out["last_runtime_error"] = lastErr
		code := classifyRuntimeError(lastErr)
		out["last_runtime_error_code"] = code
		hint := runtimeErrorHint(code)
		if isAIRuntimeError(lastErr) {
			out["last_runtime_error_source"] = "ai"
			hint = aiErrorHint(code)
		} else {
			out["last_runtime_error_source"] = "exchange"
		}
		if hint != "" {
			out["last_runtime_error_hint"] = hint
		}
	}
	if lastErrAt != "" {
		out["last_runtime_error_at"] = lastErrAt
	}
	if startupWarning != "" {
		out["startup_warning"] = startupWarning
	}
	if startupErrorKey != "" {
		out["startup_error_key"] = startupErrorKey
	}
	if st != nil {
		if act, err := st.Decision().LatestCloseAction(tr.ID, 50); err == nil && act != nil {
			out["last_exit_action"] = act.Action
			out["last_exit_symbol"] = act.Symbol
			if reason := strings.TrimSpace(act.Reasoning); reason != "" {
				out["last_exit_reason"] = reason
			}
			if !act.Timestamp.IsZero() {
				out["last_exit_at"] = act.Timestamp.UTC().Format(time.RFC3339)
			}
		}
	}
	return out
}

func traderLoadErrorKey(err error) string {
	switch {
	case errors.Is(err, trader.ErrNoTradingBalance):
		return "trader.load.no_balance"
	case errors.Is(err, trader.ErrBalanceUnavailable):
		return "trader.load.balance_unavailable"
	case errors.Is(err, trader.ErrTestnetUnsupported):
		return "trader.load.testnet_unsupported"
	default:
		return ""
	}
}

func (s *Service) consoleMyTraders(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	list, err := st.Trader().List(userID)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	out := make([]gin.H, 0, len(list))
	for _, tr := range list {
		out = append(out, s.traderInfoFromStore(tr, st))
	}
	writeJSON(c, http.StatusOK, out)
}

func (s *Service) consolePublicTraders(c *gin.Context) {
	// Same shape as my-traders for now (single-tenant self-host).
	s.consoleMyTraders(c)
}

type createTraderBody struct {
	Name                 string `json:"name"`
	AIModelID            string `json:"ai_model_id"`
	ExchangeID           string `json:"exchange_id"`
	StrategyID           string `json:"strategy_id"`
	ScanIntervalMinutes  int    `json:"scan_interval_minutes"`
	IsCrossMargin        *bool  `json:"is_cross_margin"`
	ShowInCompetition    *bool  `json:"show_in_competition"`
	BTCETHLeverage       int    `json:"btc_eth_leverage"`
	AltcoinLeverage      int    `json:"altcoin_leverage"`
	TradingSymbols       string `json:"trading_symbols"`
	CustomPrompt         string `json:"custom_prompt"`
	OverrideBasePrompt   bool   `json:"override_base_prompt"`
	SystemPromptTemplate string `json:"system_prompt_template"`
	UseAI500             bool   `json:"use_ai500"`
	UseOITop             bool   `json:"use_oi_top"`
}

func (s *Service) consoleCreateTrader(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	var body createTraderBody
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	name := strings.TrimSpace(body.Name)
	gridLaunch := strategyIsGrid(st, userID, body.StrategyID)
	if name == "" || body.ExchangeID == "" || (!gridLaunch && strings.TrimSpace(body.AIModelID) == "") {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "name / ai_model_id / exchange_id 必填"})
		return
	}
	scan := body.ScanIntervalMinutes
	if scan <= 0 {
		scan = 5
	}
	cross := true
	if body.IsCrossMargin != nil {
		cross = *body.IsCrossMargin
	}
	show := true
	if body.ShowInCompetition != nil {
		show = *body.ShowInCompetition
	}
	btcLev := body.BTCETHLeverage
	if btcLev <= 0 {
		btcLev = 5
	}
	altLev := body.AltcoinLeverage
	if altLev <= 0 {
		altLev = 5
	}
	tr := &store.Trader{
		ID:                   uuid.NewString(),
		UserID:               userID,
		Name:                 name,
		AIModelID:            body.AIModelID,
		ExchangeID:           body.ExchangeID,
		StrategyID:           body.StrategyID,
		InitialBalance:       0,
		ScanIntervalMinutes:  scan,
		IsRunning:            false,
		IsCrossMargin:        cross,
		ShowInCompetition:    show,
		BTCETHLeverage:       btcLev,
		AltcoinLeverage:      altLev,
		TradingSymbols:       body.TradingSymbols,
		UseAI500:             body.UseAI500,
		UseOITop:             body.UseOITop,
		CustomPrompt:         body.CustomPrompt,
		OverrideBasePrompt:   body.OverrideBasePrompt,
		SystemPromptTemplate: body.SystemPromptTemplate,
		CreatedAt:            time.Now().UTC(),
		UpdatedAt:            time.Now().UTC(),
	}
	if err := st.Trader().Create(tr); err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	if tm := s.eng.Traders(); tm != nil {
		if err := tm.LoadUserTradersFromStore(st, userID); err != nil {
			logger.Warnf("reload traders after create: %v", err)
		}
	}
	writeJSON(c, http.StatusOK, s.traderInfoFromStore(tr, st))
}

func (s *Service) consoleUpdateTrader(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	tr, err := st.Trader().GetByID(id)
	if err != nil || tr == nil || tr.UserID != userID {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found"})
		return
	}
	raw, err := c.GetRawData()
	if err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	var body createTraderBody
	var present map[string]json.RawMessage
	if err := json.Unmarshal(raw, &body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	_ = json.Unmarshal(raw, &present)
	has := func(key string) bool { _, ok := present[key]; return ok }
	if name := strings.TrimSpace(body.Name); name != "" {
		tr.Name = name
	}
	if body.AIModelID != "" {
		tr.AIModelID = body.AIModelID
	}
	if body.ExchangeID != "" {
		tr.ExchangeID = body.ExchangeID
	}
	if body.StrategyID != "" {
		tr.StrategyID = body.StrategyID
	}
	if body.ScanIntervalMinutes > 0 {
		tr.ScanIntervalMinutes = body.ScanIntervalMinutes
	}
	if body.IsCrossMargin != nil {
		tr.IsCrossMargin = *body.IsCrossMargin
	}
	if body.ShowInCompetition != nil {
		tr.ShowInCompetition = *body.ShowInCompetition
	}
	if body.BTCETHLeverage > 0 {
		tr.BTCETHLeverage = body.BTCETHLeverage
	}
	if body.AltcoinLeverage > 0 {
		tr.AltcoinLeverage = body.AltcoinLeverage
	}
	// Partial updates (e.g. the Autopilot strategy switcher) omit these keys;
	// only overwrite what the client actually sent.
	if has("trading_symbols") {
		tr.TradingSymbols = body.TradingSymbols
	}
	if has("custom_prompt") {
		tr.CustomPrompt = body.CustomPrompt
	}
	if has("override_base_prompt") {
		tr.OverrideBasePrompt = body.OverrideBasePrompt
	}
	if has("system_prompt_template") {
		tr.SystemPromptTemplate = body.SystemPromptTemplate
	}
	if has("use_ai500") {
		tr.UseAI500 = body.UseAI500
	}
	if has("use_oi_top") {
		tr.UseOITop = body.UseOITop
	}
	tr.UpdatedAt = time.Now().UTC()

	// Detect structural changes that require a full reload vs hot path
	// (scan interval and/or leverage can apply live without restart).
	prev, _ := st.Trader().GetByID(id)
	structural := prev == nil ||
		prev.AIModelID != tr.AIModelID ||
		prev.ExchangeID != tr.ExchangeID ||
		prev.StrategyID != tr.StrategyID ||
		prev.Name != tr.Name ||
		prev.IsCrossMargin != tr.IsCrossMargin ||
		prev.TradingSymbols != tr.TradingSymbols ||
		prev.CustomPrompt != tr.CustomPrompt ||
		prev.OverrideBasePrompt != tr.OverrideBasePrompt ||
		prev.SystemPromptTemplate != tr.SystemPromptTemplate ||
		prev.UseAI500 != tr.UseAI500 ||
		prev.UseOITop != tr.UseOITop
	leverageChanged := prev != nil &&
		(prev.BTCETHLeverage != tr.BTCETHLeverage || prev.AltcoinLeverage != tr.AltcoinLeverage)
	scanChanged := prev != nil && prev.ScanIntervalMinutes != tr.ScanIntervalMinutes
	hotOnly := !structural && (scanChanged || leverageChanged)

	if err := st.Trader().Update(tr); err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	if tm := s.eng.Traders(); tm != nil {
		if at, err := tm.GetTrader(id); err == nil && at != nil && hotOnly {
			stMap := at.GetStatus()
			if running, _ := stMap["is_running"].(bool); running {
				if scanChanged {
					at.SetScanInterval(time.Duration(tr.ScanIntervalMinutes) * time.Minute)
				}
				if leverageChanged && strings.TrimSpace(tr.StrategyID) != "" {
					if strat, sErr := st.Strategy().Get(userID, tr.StrategyID); sErr == nil && strat != nil {
						if cfg, pErr := strat.ParseConfig(); pErr == nil && cfg != nil {
							if tr.BTCETHLeverage > 0 {
								cfg.RiskControl.BTCETHMaxLeverage = tr.BTCETHLeverage
							}
							if tr.AltcoinLeverage > 0 {
								cfg.RiskControl.AltcoinMaxLeverage = tr.AltcoinLeverage
							}
							cfg.ClampLimits()
							if raw, mErr := json.Marshal(cfg); mErr == nil {
								strat.Config = string(raw)
								strat.UpdatedAt = time.Now().UTC()
								_ = st.Strategy().Update(strat)
								_ = at.ForceReloadStrategyConfig()
							}
						}
					}
				}
				writeJSON(c, http.StatusOK, s.traderInfoFromStore(tr, st))
				return
			}
		}
		tm.RemoveTrader(id)
		_ = tm.LoadUserTradersFromStore(st, userID)
	}
	writeJSON(c, http.StatusOK, s.traderInfoFromStore(tr, st))
}

func (s *Service) consoleDeleteTrader(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	if tm := s.eng.Traders(); tm != nil {
		if at, err := tm.GetTrader(id); err == nil && at != nil {
			at.Stop()
		}
		tm.RemoveTrader(id)
	}
	if err := st.Trader().Delete(userID, id); err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"ok": true})
}

func (s *Service) consoleStartTrader(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	cfg, err := st.Trader().GetFullConfig(userID, id)
	if err != nil || cfg == nil || cfg.Trader == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error":     "trader not found",
			"error_key": "trader.not_found",
		})
		return
	}

	preflight := s.runLaunchPreflight(
		userID,
		cfg.Trader.AIModelID,
		cfg.Trader.ExchangeID,
		cfg.Trader.StrategyID,
	)
	if !preflight.Ready {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error":     describeLaunchPreflightFailures(preflight),
			"error_key": "trader.start.preflight_failed",
			"preflight": preflight,
		})
		return
	}

	// Ensure in-memory trader exists after create/restart.
	if tm := s.eng.Traders(); tm != nil {
		if _, err := tm.GetTrader(id); err != nil {
			if loadErr := tm.LoadUserTradersFromStore(st, userID); loadErr != nil {
				writeJSON(c, http.StatusBadRequest, gin.H{
					"error":     fmt.Sprintf("could not load trader into runtime: %v", loadErr),
					"error_key": "trader.start.load_failed",
				})
				return
			}
		}
	}

	if err := s.StartTrader(c.Request.Context(), id); err != nil {
		if errors.Is(err, errTraderAlreadyRunning) {
			writeJSON(c, http.StatusOK, gin.H{
				"ok":        true,
				"already":   true,
				"error_key": "trader.start.already_running",
				"preflight": preflight,
			})
			return
		}
		code := classifyExchangeError(err.Error())
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error":      err.Error(),
			"error_key":  "trader.start.failed",
			"error_code": code,
			"hint":       exchangeErrorHint(code),
		})
		return
	}
	s.eng.NotifyTelegram(fmt.Sprintf(
		"▶ Autopilot started\nName: %s\nID: %s",
		cfg.Trader.Name, id,
	))
	writeJSON(c, http.StatusOK, gin.H{"ok": true, "preflight": preflight})
}

func (s *Service) consoleStopTrader(c *gin.Context) {
	st := s.eng.Store()
	userID := currentUserID(c)
	id := c.Param("id")
	var traderName string
	if st != nil {
		cfg, err := st.Trader().GetFullConfig(userID, id)
		if err != nil {
			writeJSON(c, http.StatusBadRequest, gin.H{
				"error":     "trader not found",
				"error_key": "trader.not_found",
			})
			return
		}
		if cfg != nil && cfg.Trader != nil {
			traderName = cfg.Trader.Name
		}
	}
	if err := s.StopTrader(c.Request.Context(), id); err != nil {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error":     err.Error(),
			"error_key": "trader.stop.failed",
		})
		return
	}
	if traderName == "" {
		traderName = id
	}
	s.eng.NotifyTelegram(fmt.Sprintf(
		"⏹ Autopilot stopped\nName: %s\nID: %s",
		traderName, id,
	))
	writeJSON(c, http.StatusOK, gin.H{"ok": true})
}

func (s *Service) consolePauseTrader(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	cfg, err := st.Trader().GetFullConfig(userID, id)
	if err != nil || cfg == nil || cfg.Trader == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error": "trader not found", "error_key": "trader.not_found",
		})
		return
	}
	tm := s.eng.Traders()
	if tm == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "trading disabled", "error_key": "trading.disabled"})
		return
	}
	at, err := tm.GetTrader(id)
	if err != nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": err.Error(), "error_key": "trader.not_loaded"})
		return
	}
	var body struct {
		Hours  float64 `json:"hours"`
		Reason string  `json:"reason"`
	}
	_ = c.ShouldBindJSON(&body)
	hours := body.Hours
	if hours <= 0 {
		hours = 24
	}
	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "Paused from Dashboard"
	}
	until := at.PauseTrading(time.Duration(hours*float64(time.Hour)), reason)
	writeJSON(c, http.StatusOK, gin.H{
		"ok":           true,
		"paused":       true,
		"stop_until":   until.Format(time.RFC3339),
		"pause_reason": reason,
	})
}

func (s *Service) consoleResumeTrader(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	cfg, err := st.Trader().GetFullConfig(userID, id)
	if err != nil || cfg == nil || cfg.Trader == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error": "trader not found", "error_key": "trader.not_found",
		})
		return
	}
	tm := s.eng.Traders()
	if tm == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "trading disabled", "error_key": "trading.disabled"})
		return
	}
	at, err := tm.GetTrader(id)
	if err != nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": err.Error(), "error_key": "trader.not_loaded"})
		return
	}
	at.ResumeTrading()
	writeJSON(c, http.StatusOK, gin.H{"ok": true, "paused": false})
}

func (s *Service) consoleTraderClosePosition(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	cfg, err := st.Trader().GetFullConfig(userID, id)
	if err != nil || cfg == nil || cfg.Trader == nil {
		writeJSON(c, http.StatusNotFound, gin.H{
			"error": "trader not found", "error_key": "trader.not_found",
		})
		return
	}
	var body struct {
		Symbol string `json:"symbol"`
		Side   string `json:"side"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	symbol := strings.TrimSpace(body.Symbol)
	side := strings.ToLower(strings.TrimSpace(body.Side))
	if symbol == "" || (side != "long" && side != "short") {
		writeJSON(c, http.StatusBadRequest, gin.H{
			"error": "symbol and side (long|short) are required", "error_key": "position.invalid_close",
		})
		return
	}
	tm := s.eng.Traders()
	if tm == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "trading disabled", "error_key": "trading.disabled"})
		return
	}
	at, err := tm.GetTrader(id)
	if err != nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": err.Error(), "error_key": "trader.not_loaded"})
		return
	}
	if err := at.ClosePositionManually(symbol, side); err != nil {
		writeJSON(c, http.StatusBadGateway, gin.H{"error": err.Error(), "error_key": "position.close_failed"})
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"message": symbol + " " + side + " closed"})
}

func (s *Service) consoleTraderCompetition(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	var body struct {
		ShowInCompetition    *bool   `json:"show_in_competition"`
		LeaderboardAlias     *string `json:"leaderboard_alias"`
		LeaderboardAnonymous *bool   `json:"leaderboard_anonymous"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	if body.ShowInCompetition != nil {
		if err := st.Trader().UpdateShowInCompetition(userID, id, *body.ShowInCompetition); err != nil {
			writeErr(c, http.StatusInternalServerError, err)
			return
		}
	}
	if body.LeaderboardAlias != nil || body.LeaderboardAnonymous != nil {
		tr, err := st.Trader().GetByID(id)
		if err != nil || tr == nil || tr.UserID != userID {
			writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found"})
			return
		}
		alias := tr.LeaderboardAlias
		anonymous := tr.LeaderboardAnonymous
		if body.LeaderboardAlias != nil {
			alias = strings.TrimSpace(*body.LeaderboardAlias)
			if len(alias) > 32 {
				writeJSON(c, http.StatusBadRequest, gin.H{"error": "leaderboard alias must be 32 characters or fewer"})
				return
			}
		}
		if body.LeaderboardAnonymous != nil {
			anonymous = *body.LeaderboardAnonymous
		}
		if err := st.Trader().UpdateLeaderboardIdentity(userID, id, alias, anonymous); err != nil {
			writeErr(c, http.StatusInternalServerError, err)
			return
		}
	}
	if tm := s.eng.Traders(); tm != nil {
		tm.InvalidateCompetitionCache()
	}
	writeJSON(c, http.StatusOK, gin.H{"ok": true})
}

func (s *Service) consoleTraderPrompt(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	var body struct {
		CustomPrompt string `json:"custom_prompt"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		writeErr(c, http.StatusBadRequest, err)
		return
	}
	if err := st.Trader().UpdateCustomPrompt(userID, id, body.CustomPrompt, false); err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"ok": true})
}

func (s *Service) consoleTraderConfig(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	full, err := st.Trader().GetFullConfig(userID, id)
	if err != nil || full == nil || full.Trader == nil {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found"})
		return
	}
	aiName := full.Trader.AIModelID
	if full.AIModel != nil {
		aiName = full.AIModel.Name
		if aiName == "" {
			aiName = full.AIModel.Provider
		}
	}
	exID := full.Trader.ExchangeID
	out := gin.H{
		"trader_id":             full.Trader.ID,
		"trader_name":           full.Trader.Name,
		"ai_model":              aiName,
		"exchange_id":           exID,
		"strategy_id":           full.Trader.StrategyID,
		"is_running":            full.Trader.IsRunning,
		"scan_interval_minutes": full.Trader.ScanIntervalMinutes,
		"custom_prompt":         full.Trader.CustomPrompt,
		"show_in_competition":   full.Trader.ShowInCompetition,
		"is_cross_margin":       full.Trader.IsCrossMargin,
		"initial_balance":       full.Trader.InitialBalance,
	}
	// Surface strategy risk sizing so Dashboard lev / hard-gate HUD matches
	// what Autopilot actually uses each cycle (not stale trader-table columns).
	if full.Strategy != nil {
		out["strategy_id"] = full.Strategy.ID
		out["strategy_name"] = full.Strategy.Name
		if cfg, perr := full.Strategy.ParseConfig(); perr == nil && cfg != nil {
			rc := cfg.RiskControl
			out["btc_eth_leverage"] = rc.BTCETHMaxLeverage
			out["altcoin_leverage"] = rc.AltcoinMaxLeverage
			out["max_positions"] = rc.MaxPositions
			out["max_margin_usage"] = rc.MaxMarginUsage
			out["daily_loss_limit_pct"] = rc.DailyLossLimitPct
			out["max_drawdown_limit_pct"] = rc.MaxDrawdownPct
			risk := runtimeRiskJSON(rc)
			risk["btc_eth_max_leverage"] = rc.BTCETHMaxLeverage
			risk["altcoin_max_leverage"] = rc.AltcoinMaxLeverage
			out["risk_control"] = risk
		}
	}
	writeJSON(c, http.StatusOK, out)
}

func (s *Service) consoleTraderGridRisk(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return
	}
	userID := currentUserID(c)
	id := c.Param("id")
	full, err := st.Trader().GetFullConfig(userID, id)
	if err != nil || full == nil || full.Trader == nil {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not found", "error_key": "trader.not_found"})
		return
	}
	tm := s.eng.Traders()
	if tm == nil {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "trading disabled", "error_key": "trading.disabled"})
		return
	}
	at, err := tm.GetTrader(id)
	if err != nil || at == nil {
		writeJSON(c, http.StatusNotFound, gin.H{"error": "trader not loaded", "error_key": "trader.not_loaded"})
		return
	}
	if !at.IsGridStrategy() {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "trader is not a grid strategy", "error_key": "trader.not_grid"})
		return
	}
	writeJSON(c, http.StatusOK, at.GetGridRiskInfo())
}
