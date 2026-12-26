package paper

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	"strand/internal/market"
	"strand/internal/trader/types"
)

const (
	defaultBalance = 10000.0
	feeRate        = 0.0004
)

// Books persists a paper account across process restarts.
type Books interface {
	LoadPaperBook(exchangeID string) (cash float64, state string, ok bool, err error)
	SavePaperBook(exchangeID, userID string, cash float64, state string) error
}

// PriceFunc returns the mark price used for paper fills.
type PriceFunc func(symbol string) (float64, error)

var (
	booksMu sync.RWMutex
	books   Books
)

// SetBooks attaches durable storage. A nil value keeps paper accounts in memory.
func SetBooks(b Books) {
	booksMu.Lock()
	books = b
	booksMu.Unlock()
}

func currentBooks() Books {
	booksMu.RLock()
	defer booksMu.RUnlock()
	return books
}

type position struct {
	Symbol     string    `json:"symbol"`
	Side       string    `json:"side"`
	Quantity   float64   `json:"quantity"`
	Entry      float64   `json:"entry"`
	Leverage   int       `json:"leverage"`
	Stop       float64   `json:"stop"`
	TakeProfit float64   `json:"take_profit"`
	OpenedAt   time.Time `json:"opened_at"`
}

type closedTrade struct {
	Record types.ClosedPnLRecord `json:"record"`
}

type limitOrder struct {
	OrderID    string    `json:"order_id"`
	ClientID   string    `json:"client_id"`
	Symbol     string    `json:"symbol"`
	Side       string    `json:"side"`
	Price      float64   `json:"price"`
	Quantity   float64   `json:"quantity"`
	Leverage   int       `json:"leverage"`
	ReduceOnly bool      `json:"reduce_only"`
	CreatedAt  time.Time `json:"created_at"`
}

type bookState struct {
	Positions []position     `json:"positions"`
	Closed    []closedTrade  `json:"closed"`
	Leverage  map[string]int `json:"leverage"`
	Orders    []limitOrder   `json:"orders,omitempty"`
}

// Trader is a local futures account. Orders fill at the public mark price and never leave this process.
type Trader struct {
	mu        sync.Mutex
	accountID string
	userID    string
	startCash float64
	cash      float64
	state     bookState
	loaded    bool
	prices    PriceFunc
	priceAt   map[string]time.Time
	priceVal  map[string]float64
}

// New creates a paper trader. accountID should be the exchange UUID once the account is saved.
func New(accountID, userID string, startCash float64, prices PriceFunc) *Trader {
	if startCash <= 0 {
		startCash = defaultBalance
	}
	if prices == nil {
		prices = publicMarkPrice
	}
	return &Trader{
		accountID: accountID,
		userID:    userID,
		startCash: startCash,
		cash:      startCash,
		state:     bookState{Leverage: map[string]int{}},
		prices:    prices,
		priceAt:   map[string]time.Time{},
		priceVal:  map[string]float64{},
	}
}

func publicMarkPrice(symbol string) (float64, error) {
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	if symbol == "" {
		return 0, fmt.Errorf("symbol required")
	}
	client := market.NewAPIClient()
	price, err := client.GetCurrentPrice(symbol)
	if err == nil && price > 0 {
		return price, nil
	}
	klines, kerr := client.GetKlines(symbol, "1m", 1)
	if kerr == nil && len(klines) > 0 && klines[len(klines)-1].Close > 0 {
		return klines[len(klines)-1].Close, nil
	}
	if err != nil {
		return 0, fmt.Errorf("paper mark price: %w", err)
	}
	if kerr != nil {
		return 0, fmt.Errorf("paper mark price: %w", kerr)
	}
	return 0, fmt.Errorf("paper mark price unavailable for %s", symbol)
}

func (t *Trader) loadLocked() error {
	if t.loaded {
		return nil
	}
	t.loaded = true
	if t.state.Leverage == nil {
		t.state.Leverage = map[string]int{}
	}
	store := currentBooks()
	if store == nil || t.accountID == "" {
		return nil
	}
	cash, raw, ok, err := store.LoadPaperBook(t.accountID)
	if err != nil {
		return err
	}
	if !ok {
		return t.persistLocked()
	}
	t.cash = cash
	if strings.TrimSpace(raw) != "" {
		_ = json.Unmarshal([]byte(raw), &t.state)
	}
	if t.state.Leverage == nil {
		t.state.Leverage = map[string]int{}
	}
	return nil
}

func (t *Trader) persistLocked() error {
	store := currentBooks()
	if store == nil || t.accountID == "" {
		return nil
	}
	raw, err := json.Marshal(t.state)
	if err != nil {
		return err
	}
	return store.SavePaperBook(t.accountID, t.userID, t.cash, string(raw))
}

func (t *Trader) refreshPricesLocked() {
	t.priceAt = map[string]time.Time{}
	t.priceVal = map[string]float64{}
}

func (t *Trader) mark(symbol string) (float64, error) {
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	if price, ok := t.priceVal[symbol]; ok && time.Since(t.priceAt[symbol]) < 2*time.Second {
		return price, nil
	}
	price, err := t.prices(symbol)
	if err != nil {
		return 0, err
	}
	t.priceVal[symbol] = price
	t.priceAt[symbol] = time.Now()
	return price, nil
}

func (t *Trader) settleLocked() error {
	kept := make([]position, 0, len(t.state.Positions))
	for _, pos := range t.state.Positions {
		price, err := t.mark(pos.Symbol)
		if err != nil {
			kept = append(kept, pos)
			continue
		}
		reason := ""
		if pos.Side == "long" {
			if pos.Stop > 0 && price <= pos.Stop {
				reason = "stop_loss"
			} else if pos.TakeProfit > 0 && price >= pos.TakeProfit {
				reason = "take_profit"
			}
		} else {
			if pos.Stop > 0 && price >= pos.Stop {
				reason = "stop_loss"
			} else if pos.TakeProfit > 0 && price <= pos.TakeProfit {
				reason = "take_profit"
			}
		}
		if reason == "" {
			kept = append(kept, pos)
			continue
		}
		t.closeLocked(pos, price, reason)
	}
	t.state.Positions = kept
	t.fillLimitOrdersLocked()
	return t.persistLocked()
}

func (t *Trader) fillLimitOrdersLocked() {
	if len(t.state.Orders) == 0 {
		return
	}
	kept := make([]limitOrder, 0, len(t.state.Orders))
	for _, order := range t.state.Orders {
		price, err := t.mark(order.Symbol)
		if err != nil {
			kept = append(kept, order)
			continue
		}
		fill := (order.Side == "BUY" && price <= order.Price) || (order.Side == "SELL" && price >= order.Price)
		if !fill {
			kept = append(kept, order)
			continue
		}
		if err := t.applyFillLocked(order.Symbol, order.Side, order.Quantity, order.Price, order.Leverage, order.ReduceOnly); err != nil {
			kept = append(kept, order)
		}
	}
	t.state.Orders = kept
}

func (t *Trader) applyFillLocked(symbol, side string, quantity, price float64, leverage int, reduceOnly bool) error {
	if quantity <= 0 || price <= 0 {
		return fmt.Errorf("invalid fill")
	}
	if leverage < 1 {
		leverage = t.state.Leverage[symbol]
	}
	if leverage < 1 {
		leverage = 1
	}
	idx := -1
	for i, pos := range t.state.Positions {
		if pos.Symbol == symbol {
			idx = i
			break
		}
	}
	buy := side == "BUY"
	if idx < 0 {
		if reduceOnly {
			return fmt.Errorf("no paper position on %s to reduce", symbol)
		}
		openSide := "long"
		if !buy {
			openSide = "short"
		}
		return t.openPositionLocked(symbol, openSide, quantity, price, leverage)
	}
	pos := t.state.Positions[idx]
	sameSide := (buy && pos.Side == "long") || (!buy && pos.Side == "short")
	if sameSide {
		if reduceOnly {
			return fmt.Errorf("reduce-only %s cannot add to %s", side, pos.Side)
		}
		return t.addToPositionLocked(idx, quantity, price, leverage)
	}
	closeQty := quantity
	if closeQty > pos.Quantity {
		closeQty = pos.Quantity
	}
	part := pos
	part.Quantity = closeQty
	t.closeLocked(part, price, "limit")
	remain := pos.Quantity - closeQty
	if remain > 1e-12 {
		pos.Quantity = remain
		t.state.Positions[idx] = pos
	} else {
		t.state.Positions = append(t.state.Positions[:idx], t.state.Positions[idx+1:]...)
	}
	leftover := quantity - closeQty
	if leftover <= 1e-12 {
		return nil
	}
	if reduceOnly {
		return nil
	}
	openSide := "long"
	if !buy {
		openSide = "short"
	}
	return t.openPositionLocked(symbol, openSide, leftover, price, leverage)
}

func (t *Trader) openPositionLocked(symbol, side string, quantity, price float64, leverage int) error {
	notional := price * quantity
	fee := notional * feeRate
	need := notional/float64(leverage) + fee
	equity, _, used := t.equityLocked()
	if equity-used < need {
		return fmt.Errorf("paper account has insufficient margin")
	}
	t.cash -= fee
	t.state.Leverage[symbol] = leverage
	t.state.Positions = append(t.state.Positions, position{
		Symbol:   symbol,
		Side:     side,
		Quantity: quantity,
		Entry:    price,
		Leverage: leverage,
		OpenedAt: time.Now().UTC(),
	})
	return nil
}

func (t *Trader) addToPositionLocked(idx int, quantity, price float64, leverage int) error {
	pos := t.state.Positions[idx]
	notional := price * quantity
	fee := notional * feeRate
	need := notional/float64(leverage) + fee
	equity, _, used := t.equityLocked()
	if equity-used < need {
		return fmt.Errorf("paper account has insufficient margin")
	}
	totalQty := pos.Quantity + quantity
	pos.Entry = (pos.Entry*pos.Quantity + price*quantity) / totalQty
	pos.Quantity = totalQty
	if leverage > pos.Leverage {
		pos.Leverage = leverage
	}
	t.cash -= fee
	t.state.Positions[idx] = pos
	t.state.Leverage[pos.Symbol] = pos.Leverage
	return nil
}

func pnl(pos position, price float64) float64 {
	if pos.Side == "short" {
		return (pos.Entry - price) * pos.Quantity
	}
	return (price - pos.Entry) * pos.Quantity
}

func marginOf(pos position) float64 {
	lev := pos.Leverage
	if lev < 1 {
		lev = 1
	}
	return pos.Entry * pos.Quantity / float64(lev)
}

func (t *Trader) equityLocked() (equity, unreal, used float64) {
	unreal = 0
	used = 0
	for _, pos := range t.state.Positions {
		price, err := t.mark(pos.Symbol)
		if err != nil {
			price = pos.Entry
		}
		unreal += pnl(pos, price)
		used += marginOf(pos)
	}
	return t.cash + unreal, unreal, used
}

func (t *Trader) GetBalance() (map[string]any, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	t.refreshPricesLocked()
	if err := t.settleLocked(); err != nil {
		return nil, err
	}
	equity, unreal, used := t.equityLocked()
	available := equity - used
	if available < 0 {
		available = 0
	}
	return map[string]any{
		"totalWalletBalance":    t.cash,
		"total_equity":          equity,
		"totalEquity":           equity,
		"availableBalance":      available,
		"totalUnrealizedProfit": unreal,
		"balance":               equity,
	}, nil
}

func (t *Trader) GetPositions() ([]map[string]any, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	t.refreshPricesLocked()
	if err := t.settleLocked(); err != nil {
		return nil, err
	}
	out := make([]map[string]any, 0, len(t.state.Positions))
	for _, pos := range t.state.Positions {
		price, err := t.mark(pos.Symbol)
		if err != nil {
			price = pos.Entry
		}
		amt := pos.Quantity
		if pos.Side == "short" {
			amt = -pos.Quantity
		}
		out = append(out, map[string]any{
			"symbol":           pos.Symbol,
			"positionAmt":      amt,
			"entryPrice":       pos.Entry,
			"markPrice":        price,
			"unRealizedProfit": pnl(pos, price),
			"leverage":         float64(pos.Leverage),
			"liquidationPrice": 0.0,
			"side":             pos.Side,
		})
	}
	return out, nil
}

func (t *Trader) open(symbol, side string, quantity float64, leverage int) (map[string]any, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	t.refreshPricesLocked()
	if err := t.settleLocked(); err != nil {
		return nil, err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	if quantity <= 0 {
		return nil, fmt.Errorf("quantity must be positive")
	}
	if leverage < 1 {
		leverage = t.state.Leverage[symbol]
	}
	if leverage < 1 {
		leverage = 1
	}
	price, err := t.mark(symbol)
	if err != nil {
		return nil, err
	}
	for _, pos := range t.state.Positions {
		if pos.Symbol == symbol {
			return nil, fmt.Errorf("paper account already has a %s position on %s", pos.Side, symbol)
		}
	}
	notional := price * quantity
	fee := notional * feeRate
	need := notional/float64(leverage) + fee
	equity, _, used := t.equityLocked()
	if equity-used < need {
		return nil, fmt.Errorf("paper account has insufficient margin")
	}
	t.cash -= fee
	t.state.Leverage[symbol] = leverage
	t.state.Positions = append(t.state.Positions, position{
		Symbol:   symbol,
		Side:     side,
		Quantity: quantity,
		Entry:    price,
		Leverage: leverage,
		OpenedAt: time.Now().UTC(),
	})
	if err := t.persistLocked(); err != nil {
		return nil, err
	}
	return map[string]any{"orderId": fmt.Sprintf("paper-%d", time.Now().UnixNano()), "avgPrice": price, "status": "FILLED"}, nil
}

func (t *Trader) OpenLong(symbol string, quantity float64, leverage int) (map[string]any, error) {
	return t.open(symbol, "long", quantity, leverage)
}

func (t *Trader) OpenShort(symbol string, quantity float64, leverage int) (map[string]any, error) {
	return t.open(symbol, "short", quantity, leverage)
}

func (t *Trader) closeLocked(pos position, price float64, reason string) {
	fee := price * pos.Quantity * feeRate
	realized := pnl(pos, price) - fee
	t.cash += realized
	t.state.Closed = append(t.state.Closed, closedTrade{Record: types.ClosedPnLRecord{
		Symbol:      pos.Symbol,
		Side:        pos.Side,
		EntryPrice:  pos.Entry,
		ExitPrice:   price,
		Quantity:    pos.Quantity,
		RealizedPnL: realized,
		Fee:         fee,
		Leverage:    pos.Leverage,
		EntryTime:   pos.OpenedAt,
		ExitTime:    time.Now().UTC(),
		OrderID:     fmt.Sprintf("paper-close-%d", time.Now().UnixNano()),
		CloseType:   reason,
		ExchangeID:  t.accountID,
	}})
}

func (t *Trader) closeSide(symbol, side string, quantity float64) (map[string]any, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	t.refreshPricesLocked()
	if err := t.settleLocked(); err != nil {
		return nil, err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	price, err := t.mark(symbol)
	if err != nil {
		return nil, err
	}
	kept := make([]position, 0, len(t.state.Positions))
	closed := false
	for _, pos := range t.state.Positions {
		if pos.Symbol != symbol || pos.Side != side {
			kept = append(kept, pos)
			continue
		}
		qty := quantity
		if qty <= 0 || qty >= pos.Quantity {
			t.closeLocked(pos, price, "manual")
			closed = true
			continue
		}
		part := pos
		part.Quantity = qty
		t.closeLocked(part, price, "manual")
		pos.Quantity -= qty
		kept = append(kept, pos)
		closed = true
	}
	t.state.Positions = kept
	if !closed {
		return nil, fmt.Errorf("no paper %s position on %s", side, symbol)
	}
	if err := t.persistLocked(); err != nil {
		return nil, err
	}
	return map[string]any{"avgPrice": price, "status": "FILLED"}, nil
}

func (t *Trader) CloseLong(symbol string, quantity float64) (map[string]any, error) {
	return t.closeSide(symbol, "long", quantity)
}

func (t *Trader) CloseShort(symbol string, quantity float64) (map[string]any, error) {
	return t.closeSide(symbol, "short", quantity)
}

func (t *Trader) SetLeverage(symbol string, leverage int) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return err
	}
	if leverage < 1 {
		leverage = 1
	}
	t.state.Leverage[strings.ToUpper(strings.TrimSpace(symbol))] = leverage
	return t.persistLocked()
}

func (t *Trader) SetMarginMode(symbol string, isCrossMargin bool) error { return nil }

func (t *Trader) GetMarketPrice(symbol string) (float64, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.refreshPricesLocked()
	return t.mark(symbol)
}

func (t *Trader) setTrigger(symbol, positionSide string, stop bool, price float64) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	want := "long"
	if strings.EqualFold(positionSide, "SHORT") {
		want = "short"
	}
	for i := range t.state.Positions {
		if t.state.Positions[i].Symbol == symbol && t.state.Positions[i].Side == want {
			if stop {
				t.state.Positions[i].Stop = price
			} else {
				t.state.Positions[i].TakeProfit = price
			}
			return t.persistLocked()
		}
	}
	return fmt.Errorf("no paper %s position on %s", want, symbol)
}

func (t *Trader) SetStopLoss(symbol string, positionSide string, quantity, stopPrice float64) error {
	return t.setTrigger(symbol, positionSide, true, stopPrice)
}

func (t *Trader) SetTakeProfit(symbol string, positionSide string, quantity, takeProfitPrice float64) error {
	return t.setTrigger(symbol, positionSide, false, takeProfitPrice)
}

func (t *Trader) clearTrigger(symbol string, stop, take bool) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	for i := range t.state.Positions {
		if symbol != "" && t.state.Positions[i].Symbol != symbol {
			continue
		}
		if stop {
			t.state.Positions[i].Stop = 0
		}
		if take {
			t.state.Positions[i].TakeProfit = 0
		}
	}
	return t.persistLocked()
}

func (t *Trader) CancelStopLossOrders(symbol string) error {
	return t.clearTrigger(symbol, true, false)
}
func (t *Trader) CancelTakeProfitOrders(symbol string) error {
	return t.clearTrigger(symbol, false, true)
}
func (t *Trader) CancelAllOrders(symbol string) error {
	if err := t.clearTrigger(symbol, true, true); err != nil {
		return err
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	kept := make([]limitOrder, 0, len(t.state.Orders))
	for _, order := range t.state.Orders {
		if symbol != "" && order.Symbol != symbol {
			kept = append(kept, order)
		}
	}
	t.state.Orders = kept
	return t.persistLocked()
}
func (t *Trader) CancelStopOrders(symbol string) error {
	return t.clearTrigger(symbol, true, true)
}

func (t *Trader) FormatQuantity(symbol string, quantity float64) (string, error) {
	if quantity <= 0 {
		return "0", nil
	}
	rounded := math.Floor(quantity*1000) / 1000
	if rounded <= 0 {
		rounded = quantity
	}
	return fmt.Sprintf("%.3f", rounded), nil
}

func (t *Trader) GetOrderStatus(symbol string, orderID string) (map[string]any, error) {
	return map[string]any{"status": "FILLED", "avgPrice": 0.0, "executedQty": 0.0, "commission": 0.0}, nil
}

func (t *Trader) GetClosedPnL(startTime time.Time, limit int) ([]types.ClosedPnLRecord, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	out := make([]types.ClosedPnLRecord, 0, len(t.state.Closed))
	for _, item := range t.state.Closed {
		if !startTime.IsZero() && item.Record.ExitTime.Before(startTime) {
			continue
		}
		out = append(out, item.Record)
	}
	if limit > 0 && len(out) > limit {
		out = out[len(out)-limit:]
	}
	return out, nil
}

func (t *Trader) GetOpenOrders(symbol string) ([]types.OpenOrder, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	t.refreshPricesLocked()
	if err := t.settleLocked(); err != nil {
		return nil, err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	var out []types.OpenOrder
	for _, pos := range t.state.Positions {
		if symbol != "" && pos.Symbol != symbol {
			continue
		}
		side := "SELL"
		if pos.Side == "short" {
			side = "BUY"
		}
		if pos.Stop > 0 {
			out = append(out, types.OpenOrder{OrderID: pos.Symbol + "-sl", Symbol: pos.Symbol, Side: side, PositionSide: strings.ToUpper(pos.Side), Type: "STOP_MARKET", StopPrice: pos.Stop, Quantity: pos.Quantity, Status: "NEW"})
		}
		if pos.TakeProfit > 0 {
			out = append(out, types.OpenOrder{OrderID: pos.Symbol + "-tp", Symbol: pos.Symbol, Side: side, PositionSide: strings.ToUpper(pos.Side), Type: "TAKE_PROFIT_MARKET", StopPrice: pos.TakeProfit, Quantity: pos.Quantity, Status: "NEW"})
		}
	}
	for _, order := range t.state.Orders {
		if symbol != "" && order.Symbol != symbol {
			continue
		}
		out = append(out, types.OpenOrder{
			OrderID:  order.OrderID,
			Symbol:   order.Symbol,
			Side:     order.Side,
			Type:     "LIMIT",
			Price:    order.Price,
			Quantity: order.Quantity,
			Status:   "NEW",
		})
	}
	return out, nil
}

var _ types.GridTrader = (*Trader)(nil)

func (t *Trader) PlaceLimitOrder(req *types.LimitOrderRequest) (*types.LimitOrderResult, error) {
	if req == nil || (req.Side != "BUY" && req.Side != "SELL") || req.Quantity <= 0 || req.Price <= 0 {
		return nil, fmt.Errorf("invalid limit order request")
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return nil, err
	}
	t.refreshPricesLocked()
	if err := t.settleLocked(); err != nil {
		return nil, err
	}
	symbol := strings.ToUpper(strings.TrimSpace(req.Symbol))
	if symbol == "" {
		return nil, fmt.Errorf("symbol required")
	}
	leverage := req.Leverage
	if leverage < 1 {
		leverage = t.state.Leverage[symbol]
	}
	if leverage < 1 {
		leverage = 1
	}
	t.state.Leverage[symbol] = leverage
	mark, err := t.mark(symbol)
	if err != nil {
		return nil, err
	}
	marketable := (req.Side == "BUY" && mark <= req.Price) || (req.Side == "SELL" && mark >= req.Price)
	if req.PostOnly && marketable {
		return nil, fmt.Errorf("post-only order would take liquidity")
	}
	orderID := strings.TrimSpace(req.ClientID)
	if orderID == "" {
		orderID = fmt.Sprintf("paper-limit-%d", time.Now().UnixNano())
	}
	status := "NEW"
	if marketable {
		if err := t.applyFillLocked(symbol, req.Side, req.Quantity, mark, leverage, req.ReduceOnly); err != nil {
			return nil, err
		}
		status = "FILLED"
	} else {
		t.state.Orders = append(t.state.Orders, limitOrder{
			OrderID:    orderID,
			ClientID:   req.ClientID,
			Symbol:     symbol,
			Side:       req.Side,
			Price:      req.Price,
			Quantity:   req.Quantity,
			Leverage:   leverage,
			ReduceOnly: req.ReduceOnly,
			CreatedAt:  time.Now().UTC(),
		})
	}
	if err := t.persistLocked(); err != nil {
		return nil, err
	}
	return &types.LimitOrderResult{
		OrderID:  orderID,
		ClientID: req.ClientID,
		Symbol:   symbol,
		Side:     req.Side,
		Price:    req.Price,
		Quantity: req.Quantity,
		Status:   status,
	}, nil
}

func (t *Trader) CancelOrder(symbol, orderID string) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err := t.loadLocked(); err != nil {
		return err
	}
	symbol = strings.ToUpper(strings.TrimSpace(symbol))
	kept := make([]limitOrder, 0, len(t.state.Orders))
	found := false
	for _, order := range t.state.Orders {
		if order.OrderID == orderID && (symbol == "" || order.Symbol == symbol) {
			found = true
			continue
		}
		kept = append(kept, order)
	}
	if !found {
		return fmt.Errorf("paper order %s not found", orderID)
	}
	t.state.Orders = kept
	return t.persistLocked()
}

func (t *Trader) GetOrderBook(symbol string, depth int) (bids, asks [][]float64, err error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.refreshPricesLocked()
	price, err := t.mark(symbol)
	if err != nil {
		return nil, nil, err
	}
	if depth <= 0 {
		depth = 1
	}
	tick := price * 0.0001
	if tick <= 0 {
		tick = 0.01
	}
	for i := 0; i < depth; i++ {
		offset := tick * float64(i+1)
		bids = append(bids, []float64{price - offset, 1})
		asks = append(asks, []float64{price + offset, 1})
	}
	return bids, asks, nil
}
