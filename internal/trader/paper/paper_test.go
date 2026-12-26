package paper

import (
	"testing"
	"time"

	"strand/internal/trader/types"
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

func TestPaperLimitOrdersRestAndFill(t *testing.T) {
	price := 100.0
	tr := New("acct-limit", "user", 10000, func(symbol string) (float64, error) { return price, nil })
	buy, err := tr.PlaceLimitOrder(&types.LimitOrderRequest{
		Symbol: "BTCUSDT", Side: "BUY", Price: 95, Quantity: 1, Leverage: 2, ClientID: "buy-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	sell, err := tr.PlaceLimitOrder(&types.LimitOrderRequest{
		Symbol: "BTCUSDT", Side: "SELL", Price: 105, Quantity: 1, Leverage: 2, ClientID: "sell-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	orders, err := tr.GetOpenOrders("BTCUSDT")
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 2 {
		t.Fatalf("expected 2 resting orders, got %d", len(orders))
	}
	price = 94
	orders, err = tr.GetOpenOrders("BTCUSDT")
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || orders[0].OrderID != sell.OrderID {
		t.Fatalf("buy should fill at 94, remaining=%+v buy=%s", orders, buy.OrderID)
	}
	positions, err := tr.GetPositions()
	if err != nil {
		t.Fatal(err)
	}
	if len(positions) != 1 || positions[0]["side"] != "long" {
		t.Fatalf("expected long after buy fill, got %+v", positions)
	}
	if err := tr.CancelOrder("BTCUSDT", sell.OrderID); err != nil {
		t.Fatal(err)
	}
	orders, err = tr.GetOpenOrders("BTCUSDT")
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 0 {
		t.Fatalf("expected no resting orders after cancel, got %+v", orders)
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
