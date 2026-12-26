package api

import (
	"net/http"

	"strand/internal/config"
	"strand/internal/logger"
	"strand/internal/settings"

	"github.com/gin-gonic/gin"
)

// Handler mounts the HTTP routes.
//
// - /api/v1/* : existing Strand CLI / operator API
// - /api/*    : web console API matching strand-web clients
func Handler(svc API, cfg settings.Settings) http.Handler {
	gin.SetMode(settings.NormalizeGinMode(cfg.API.Mode))
	r := gin.New()
	// Only loopback / private-network reverse proxies (bundled nginx, local
	// Caddy) may set X-Forwarded-For; otherwise clients could spoof it to
	// dodge the per-IP rate limit.
	_ = r.SetTrustedProxies(trustedProxyCIDRs)
	r.Use(gin.Recovery())
	r.Use(rateLimitMiddleware(newIPRateLimiter(20, 40)))

	concrete, _ := svc.(*Service)

	// --- v1 operator API (unchanged) ---
	base := config.ApiUri
	g := r.Group(base)
	g.GET("/health", healthHandler(svc))
	auth := g.Group("")
	auth.Use(requireAuth(cfg.API.Token))
	{
		auth.GET("/status", statusHandler(svc))
		auth.GET("/agents", agentsHandler(svc))
		auth.GET("/platforms", platformsHandler(svc))
		auth.GET("/traders", tradersListHandler(svc))
		auth.GET("/traders/:id", traderGetHandler(svc))
		auth.POST("/traders/:id/start", traderStartHandler(svc))
		auth.POST("/traders/:id/stop", traderStopHandler(svc))
	}
	r.GET("/api/health", healthHandler(svc))

	if concrete == nil {
		return r
	}
	concrete.apiToken = cfg.API.Token
	if cfg.API.TransportEncryptionEnabled() {
		tc, err := loadTransportCrypto(cfg.Data.Dir)
		if err != nil {
			logger.Warnf("transport encryption disabled: %v", err)
		} else {
			concrete.transport = tc
		}
	}

	// --- web console API under /api ---
	web := r.Group("/api")
	web.GET("/config", concrete.consoleConfig)
	web.GET("/crypto/config", concrete.consoleCryptoConfig)
	web.GET("/crypto/public-key", concrete.consoleCryptoPublicKey)
	web.POST("/register", concrete.consoleRegister)
	web.POST("/login", concrete.consoleLogin)
	web.POST("/admin-login", concrete.consoleAdminLogin)
	web.POST("/logout", concrete.consoleLogout)
	web.POST("/password/forgot", concrete.consoleForgotPassword)
	web.POST("/password/reset", concrete.consoleResetPassword)

	// Public market catalog (no secrets) — powers Markets page without login.
	web.GET("/chains", concrete.consoleChains)
	web.GET("/symbols", concrete.consoleSymbols)
	web.GET("/klines", concrete.consoleKlines)
	web.GET("/depth", concrete.consoleDepth)

	// Public leaderboard (opt-in traders only; no keys / balances secrets).
	web.GET("/competition", concrete.consoleCompetition)
	web.GET("/top-traders", concrete.consoleCompetition)
	web.GET("/competition/rules", concrete.consoleCompetitionRulesGet)

	// Read-only public market data and default strategy configuration for guests.
	web.GET("/planning/markets", concrete.consolePlanningMarkets)
	web.GET("/planning/instrument", concrete.consolePlanningInstrument)
	web.GET("/planning/candles", concrete.consolePlanningCandles)
	web.GET("/planning/feed", concrete.consolePlanningFeed)
	web.GET("/strategies/default-config", concrete.consoleStrategyDefaultConfig)

	authed := web.Group("")
	authed.Use(requireUserAuth(cfg.API.Token))
	{
		authed.PUT("/user/password", concrete.consoleChangePassword)
		authed.GET("/me", concrete.consoleMe)
		authed.GET("/exchanges/permissions", concrete.consoleExchangePermissionMatrix)
		authed.GET("/exchanges/:id/permissions", concrete.consoleExchangePermissions)
		// traders
		authed.GET("/my-traders", concrete.consoleMyTraders)
		authed.GET("/traders", concrete.consolePublicTraders)
		authed.POST("/traders", concrete.consoleCreateTrader)
		authed.PUT("/traders/:id", concrete.consoleUpdateTrader)
		authed.PUT("/traders/:id/runtime", concrete.consoleTraderRuntime)
		authed.DELETE("/traders/:id", concrete.consoleDeleteTrader)
		authed.POST("/traders/:id/start", concrete.consoleStartTrader)
		authed.POST("/traders/:id/stop", concrete.consoleStopTrader)
		authed.POST("/traders/:id/pause", concrete.consolePauseTrader)
		authed.POST("/traders/:id/resume", concrete.consoleResumeTrader)
		authed.POST("/traders/:id/close-position", concrete.consoleTraderClosePosition)
		authed.PUT("/traders/:id/competition", concrete.consoleTraderCompetition)
		authed.PUT("/traders/:id/prompt", concrete.consoleTraderPrompt)
		authed.GET("/traders/:id/config", concrete.consoleTraderConfig)
		authed.GET("/traders/:id/public-config", concrete.consoleTraderConfig)
		authed.GET("/traders/:id/grid-risk", concrete.consoleTraderGridRisk)

		// runtime / dashboard
		authed.GET("/status", concrete.consoleTraderStatus)
		authed.GET("/account", concrete.consoleAccount)
		authed.GET("/positions", concrete.consolePositions)
		authed.GET("/decisions", concrete.consoleDecisions)
		authed.GET("/decisions/latest", concrete.consoleDecisionsLatest)
		authed.GET("/statistics", concrete.consoleStatistics)
		authed.GET("/statistics/full", concrete.consoleStatisticsFull)
		// models / exchanges
		authed.GET("/models", concrete.consoleModels)
		authed.PUT("/models", concrete.transportDecryptMiddleware, concrete.consoleUpdateModels)
		authed.POST("/models/test", concrete.consoleTestModel)
		authed.DELETE("/models/:id", concrete.consoleDeleteModel)
		authed.GET("/supported-models", concrete.consoleSupportedModels)
		authed.GET("/exchanges", concrete.consoleExchanges)
		authed.POST("/exchanges", concrete.transportDecryptMiddleware, concrete.consoleCreateExchange)
		authed.PUT("/exchanges", concrete.transportDecryptMiddleware, concrete.consoleUpdateExchanges)
		authed.POST("/exchanges/test", concrete.consoleTestExchange)
		authed.DELETE("/exchanges/:id", concrete.consoleDeleteExchange)
		authed.GET("/exchanges/account-state", concrete.consoleExchangeAccountState)
		authed.GET("/supported-exchanges", concrete.consoleSupportedExchanges)
		authed.GET("/prompt-templates", concrete.consolePromptTemplates)
		authed.GET("/server-ip", concrete.consoleServerIP)
		authed.GET("/backup/export", concrete.consoleBackupExport)
		authed.POST("/backup/import", concrete.consoleBackupImport)

		// strategies
		authed.GET("/strategies", concrete.consoleStrategies)
		authed.POST("/strategies", concrete.consoleStrategyCreate)
		authed.GET("/strategies/active", concrete.consoleStrategyActive)
		authed.GET("/strategies/:id", concrete.consoleStrategyGet)
		authed.PUT("/strategies/:id", concrete.consoleStrategyUpdate)
		authed.DELETE("/strategies/:id", concrete.consoleStrategyDelete)
		authed.POST("/strategies/:id/activate", concrete.consoleStrategyActivate)
		authed.POST("/strategies/:id/duplicate", concrete.consoleStrategyDuplicate)
		authed.POST("/strategies/:id/backtest", concrete.consoleStrategyBacktest)

		// authenticated account history
		authed.GET("/equity-history", concrete.consoleEquityHistory)
		authed.POST("/equity-history-batch", concrete.consoleEquityHistoryBatch)
		authed.GET("/positions/history", concrete.consolePositionsHistory)
		authed.GET("/positions/replay", concrete.consolePositionReplay)

		// AI market chat
		authed.GET("/chat/tools", concrete.consoleChatTools)
		authed.POST("/chat/tools/test", concrete.consoleChatToolTest)
		authed.POST("/chat/completions", concrete.consoleChatCompletions)
		authed.POST("/chat/stream", concrete.consoleChatStream)
		authed.GET("/chat/sessions", concrete.consoleChatSessionsList)
		authed.POST("/chat/sessions", concrete.consoleChatSessionCreate)
		authed.GET("/chat/sessions/:id", concrete.consoleChatSessionGet)
		authed.PUT("/chat/sessions/:id", concrete.consoleChatSessionRename)
		authed.DELETE("/chat/sessions/:id", concrete.consoleChatSessionDelete)

		authed.GET("/risk-events", concrete.consoleRiskEvents)
		authed.POST("/launch/preflight", concrete.consoleLaunchPreflight)
		authed.GET("/traders/:id/preflight", concrete.consoleTraderPreflight)
		// Telegram, Discord and Slack configs are deployment-wide and receive every trader's alerts.
		authed.GET("/telegram", concrete.requireAdmin, concrete.consoleTelegramGet)
		authed.POST("/telegram", concrete.requireAdmin, concrete.consoleTelegramSave)
		authed.DELETE("/telegram/binding", concrete.requireAdmin, concrete.consoleTelegramUnbind)
		authed.POST("/telegram/model", concrete.requireAdmin, concrete.consoleTelegramSetModel)
		authed.GET("/notify/:type", concrete.requireAdmin, concrete.consoleNotifyChannelGet)
		authed.POST("/notify/:type", concrete.requireAdmin, concrete.consoleNotifyChannelSave)
		authed.DELETE("/notify/:type/binding", concrete.requireAdmin, concrete.consoleNotifyChannelUnbind)
		authed.DELETE("/notify/:type", concrete.requireAdmin, concrete.consoleNotifyChannelClear)

		// Unified messaging channels (chat + alerts, Web/CLI configured)
		authed.GET("/messaging/supported", concrete.consoleMessagingSupported)
		authed.GET("/messaging/workspace", concrete.consoleMessagingWorkspaceGet)
		authed.PUT("/messaging/workspace", concrete.consoleMessagingWorkspacePut)
		authed.GET("/messaging/channels", concrete.consoleMessagingChannelsList)
		authed.POST("/messaging/channels", concrete.consoleMessagingChannelCreate)
		authed.PUT("/messaging/channels/:id", concrete.consoleMessagingChannelUpdate)
		authed.DELETE("/messaging/channels/:id", concrete.consoleMessagingChannelDelete)
		authed.POST("/messaging/reload", concrete.consoleMessagingReload)

		// Unified resources: health + scene defaults (model/agent/platform/exchange)
		authed.GET("/resources", concrete.consoleResourcesOverview)
		authed.GET("/resources/defaults", concrete.consoleResourcesDefaultsGet)
		authed.PUT("/resources/defaults", concrete.consoleResourcesDefaultsPut)
		authed.PUT("/resources/usage-budget", concrete.consoleResourcesUsageBudgetPut)
		authed.POST("/resources/:kind/:id/test", concrete.consoleResourceTest)
		authed.GET("/resources/:kind/:id/detail", concrete.consoleResourceDetail)
		authed.POST("/resources/:kind/:id/reveal", concrete.consoleResourceReveal)
		authed.PUT("/resources/agent/:id/enabled", concrete.consoleAgentSetEnabled)

		authed.PUT("/competition/rules", concrete.requireAdmin, concrete.consoleCompetitionRulesPut)

		// Frontier Trade planning (compile + live approve/execute)
		authed.GET("/planning/state", concrete.consolePlanningState)
		authed.GET("/planning/conversations", concrete.consolePlanningConversations)
		authed.GET("/planning/preferences", concrete.consolePlanningPreferencesGet)
		authed.PUT("/planning/preferences", concrete.consolePlanningPreferencesPut)
		authed.GET("/planning/ai500", concrete.consolePlanningAI500)
		authed.GET("/planning/account", concrete.consolePlanningAccount)
		authed.POST("/planning/compile", concrete.consolePlanningCompile)
		authed.POST("/planning/approve", concrete.consolePlanningApprove)
		authed.POST("/planning/execute", concrete.consolePlanningExecute)
		authed.POST("/planning/check-status", concrete.consolePlanningCheckStatus)
		authed.POST("/planning/stop", concrete.consolePlanningStop)
		authed.POST("/planning/reconcile", concrete.consolePlanningReconcile)
		authed.POST("/planning/close-position", concrete.consolePlanningClosePosition)
		authed.POST("/planning/chat", concrete.consolePlanningChat)
		authed.GET("/planning/entry-plugins", concrete.consolePlanningEntryPlugins)
		authed.POST("/planning/entry-plugins", concrete.consolePlanningEntryPlugins)
		authed.GET("/planning/data-plugins", concrete.consolePlanningDataPlugins)
		authed.POST("/planning/data-plugins", concrete.consolePlanningDataPlugins)
		authed.GET("/planning/plugin-data", concrete.consolePlanningPluginData)
		authed.GET("/open-orders", concrete.consoleOpenOrders)

		// Hyperliquid agent wallet / connect
		authed.POST("/wallet/generate", concrete.consoleWalletGenerate)
		authed.GET("/hyperliquid/connect-config", concrete.consoleHyperliquidConnectConfig)
		authed.GET("/hyperliquid/account", concrete.consoleHyperliquidAccount)
		authed.GET("/hyperliquid/agent", concrete.consoleHyperliquidAgent)
		authed.POST("/hyperliquid/submit-exchange", concrete.consoleHyperliquidSubmitExchange)
	}

	return r
}
