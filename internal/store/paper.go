package store

import (
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// PaperBook is the simulated futures account for one paper exchange.
type PaperBook struct {
	ExchangeID string    `gorm:"primaryKey" json:"exchange_id"`
	UserID     string    `gorm:"index;not null" json:"user_id"`
	Cash       float64   `gorm:"not null" json:"cash"`
	State      string    `gorm:"not null;default:'{}'" json:"state"`
	UpdatedAt  time.Time `json:"updated_at"`
}

func (PaperBook) TableName() string { return "paper_books" }

func (s *Store) initPaperTables() error {
	return s.gdb.AutoMigrate(&PaperBook{})
}

// LoadPaperBook returns the saved book. ok is false when the account has not traded yet.
func (s *Store) LoadPaperBook(exchangeID string) (cash float64, state string, ok bool, err error) {
	if s == nil || exchangeID == "" {
		return 0, "", false, nil
	}
	var row PaperBook
	err = s.gdb.Where("exchange_id = ?", exchangeID).First(&row).Error
	if err == gorm.ErrRecordNotFound {
		return 0, "", false, nil
	}
	if err != nil {
		return 0, "", false, err
	}
	return row.Cash, row.State, true, nil
}

// SavePaperBook upserts the simulated account.
func (s *Store) SavePaperBook(exchangeID, userID string, cash float64, state string) error {
	if s == nil || exchangeID == "" {
		return nil
	}
	row := PaperBook{
		ExchangeID: exchangeID,
		UserID:     userID,
		Cash:       cash,
		State:      state,
		UpdatedAt:  time.Now().UTC(),
	}
	return s.gdb.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "exchange_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"cash", "state", "updated_at", "user_id"}),
	}).Create(&row).Error
}

// DeletePaperBook removes the simulated account when the exchange is deleted.
func (s *Store) DeletePaperBook(exchangeID string) error {
	if s == nil || exchangeID == "" {
		return nil
	}
	return s.gdb.Where("exchange_id = ?", exchangeID).Delete(&PaperBook{}).Error
}

// SetPaperBalance stores the starting balance shown before the first paper trade.
func (s *ExchangeStore) SetPaperBalance(userID, id string, balance float64) error {
	if balance <= 0 {
		balance = 10000
	}
	return s.db.Model(&Exchange{}).
		Where("id = ? AND user_id = ?", id, userID).
		Updates(map[string]any{"paper_balance": balance, "updated_at": time.Now().UTC()}).Error
}
