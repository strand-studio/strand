package paper

import (
	"testing"
	"time"
)

func TestPaperOpenCloseAndStop(t *testing.T) {
	price := 100.0
	tr := New("acct", "user", 10000, func(symbol string) (float64, error) { return price, nil })
	if _, err := tr.OpenLong("BTCUSDT", 1, 5); err != nil {
		t.Fatal(err)
	}
	bal, err := tr.GetBalance()
	if err != nil {
		t.Fatal(err)
	}
	equity, _ := bal["total_equity"].(float64)
	if equity >= 10000 {
		t.Fatalf("open fee should reduce equity, got %v", equity)
	}
	if err := tr.SetStopLoss("BTCUSDT", "LONG", 1, 90); err != nil {
		t.Fatal(err)
	}
	price = 89
	positions, err := tr.GetPositions()
	if err != nil {
		t.Fatal(err)
	}
	if len(positions) != 0 {
		t.Fatalf("stop should close the position, still %d", len(positions))
	}
	closed, err := tr.GetClosedPnL(time.Time{}, 10)
	if err != nil || len(closed) != 1 || closed[0].CloseType != "stop_loss" {
		t.Fatalf("closed pnl: %v %+v", err, closed)
	}
}

func TestPaperBalanceWithoutPrice(t *testing.T) {
	tr := New("", "user", 2500, func(symbol string) (float64, error) {
		return 0, errPriceDown
	})
	bal, err := tr.GetBalance()
	if err != nil {
		t.Fatal(err)
	}
	if bal["total_equity"] != 2500.0 {
		t.Fatalf("empty paper account should report starting cash, got %v", bal["total_equity"])
	}
}

var errPriceDown = errString("price unavailable")

type errString string

func (e errString) Error() string { return string(e) }
