package store

import (
	"strings"
	"time"

	"gorm.io/gorm"
)

// Risk event kinds persisted for the Strategy / Portfolio history views.
const (
	RiskEventHardGate      = "hard_gate"       // daily loss / drawdown pause
	RiskEventManualPause   = "manual_pause"    // user pressed Pause
	RiskEventSafeMode      = "safe_mode"       // repeated AI failures
	RiskEventTradingBlock  = "trading_block"   // exchange trade auth failed
	RiskEventResume        = "resume"          // pause / safe mode cleared
	RiskEventSafeModeClear = "safe_mode_clear" // AI recovered
)

// RiskEvent is one transition of an Autopilot risk gate.
type RiskEvent struct {
	ID         uint      `gorm:"primaryKey" json:"id"`
	UserID     string    `gorm:"index:idx_risk_user_time;size:64;not null" json:"-"`
	TraderID   string    `gorm:"index;size:128;not null" json:"trader_id"`
	TraderName string    `gorm:"size:255" json:"trader_name"`
	StrategyID string    `gorm:"index;size:128" json:"strategy_id"`
	Kind       string    `gorm:"size:32;not null" json:"kind"`
	Reason     string    `gorm:"type:text" json:"reason"`
	CreatedAt  time.Time `gorm:"index:idx_risk_user_time" json:"created_at"`
}

func (RiskEvent) TableName() string { return "risk_events" }

type RiskEventStore struct {
	db *gorm.DB
}

func NewRiskEventStore(db *gorm.DB) *RiskEventStore {
	return &RiskEventStore{db: db}
}

func (s *RiskEventStore) initTables() error {
	return s.db.AutoMigrate(&RiskEvent{})
}

// Record appends one event. Empty trader/kind is ignored.
func (s *RiskEventStore) Record(ev *RiskEvent) error {
	if s == nil || s.db == nil || ev == nil {
		return nil
	}
	ev.TraderID = strings.TrimSpace(ev.TraderID)
	ev.Kind = strings.TrimSpace(ev.Kind)
	if ev.TraderID == "" || ev.Kind == "" {
		return nil
	}
	ev.UserID = normalizeUser(ev.UserID)
	if len(ev.Reason) > 2000 {
		ev.Reason = ev.Reason[:2000]
	}
	if ev.CreatedAt.IsZero() {
		ev.CreatedAt = time.Now().UTC()
	}
	return s.db.Create(ev).Error
}

// RiskEventFilter narrows ListRiskEvents. Zero values mean "any".
type RiskEventFilter struct {
	TraderIDs  []string
	StrategyID string
	Limit      int
}

// List returns newest-first events for the user.
func (s *RiskEventStore) List(userID string, f RiskEventFilter) ([]*RiskEvent, error) {
	if s == nil || s.db == nil {
		return []*RiskEvent{}, nil
	}
	limit := f.Limit
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	q := s.db.Where("user_id = ?", normalizeUser(userID))
	ids := make([]string, 0, len(f.TraderIDs))
	for _, id := range f.TraderIDs {
		if id = strings.TrimSpace(id); id != "" {
			ids = append(ids, id)
		}
	}
	sid := strings.TrimSpace(f.StrategyID)
	switch {
	case sid != "" && len(ids) > 0:
		q = q.Where("(strategy_id = ? OR trader_id IN ?)", sid, ids)
	case sid != "":
		q = q.Where("strategy_id = ?", sid)
	case len(ids) > 0:
		q = q.Where("trader_id IN ?", ids)
	}
	var out []*RiskEvent
	if err := q.Order("created_at DESC").Order("id DESC").Limit(limit).Find(&out).Error; err != nil {
		return nil, err
	}
	if out == nil {
		out = []*RiskEvent{}
	}
	return out, nil
}
