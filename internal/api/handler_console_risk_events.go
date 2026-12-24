package api

import (
	"net/http"
	"strconv"
	"strings"

	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

// consoleRiskEvents lists persisted hard-gate / Safe Mode / trading-block
// transitions. Filters: ?strategy_id= (events recorded under that strategy plus
// every trader currently bound to it), ?trader_id=, ?limit= (default 100).
func (s *Service) consoleRiskEvents(c *gin.Context) {
	st := s.eng.Store()
	if st == nil {
		writeJSON(c, http.StatusOK, gin.H{"events": []any{}})
		return
	}
	userID := currentUserID(c)
	strategyID := strings.TrimSpace(c.Query("strategy_id"))
	traderID := strings.TrimSpace(c.Query("trader_id"))
	limit, _ := strconv.Atoi(c.Query("limit"))

	filter := store.RiskEventFilter{StrategyID: strategyID, Limit: limit}
	if traderID != "" {
		filter.TraderIDs = []string{traderID}
	}
	if strategyID != "" && traderID == "" {
		if traders, err := st.Trader().List(userID); err == nil {
			for _, tr := range traders {
				if tr != nil && tr.StrategyID == strategyID {
					filter.TraderIDs = append(filter.TraderIDs, tr.ID)
				}
			}
		}
	}
	events, err := st.RiskEvents().List(userID, filter)
	if err != nil {
		writeErr(c, http.StatusInternalServerError, err)
		return
	}
	writeJSON(c, http.StatusOK, gin.H{"events": events})
}
