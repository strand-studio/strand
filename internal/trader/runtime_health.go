package trader

import (
	"time"
)

// Runtime health state written by the run-loop goroutine and read by the API
// layer (GetStatus). Everything here goes through runtimeHealthMu so the
// dashboard can poll without racing the trading loop.

func (at *AutoTrader) checkTradingAuthorization() error {
	checker, ok := at.trader.(interface{ CheckTradingAuthorization() error })
	if !ok {
		return nil
	}
	err := checker.CheckTradingAuthorization()
	at.runtimeHealthMu.Lock()
	defer at.runtimeHealthMu.Unlock()
	at.tradingBlocked = err != nil
	at.tradingError = ""
	if err != nil {
		at.tradingError = err.Error()
	}
	at.tradingCheckedAt = time.Now().UTC()
	return err
}

func (at *AutoTrader) setSafeMode(active bool, reason string) {
	at.runtimeHealthMu.Lock()
	was := at.safeMode
	at.safeMode = active
	at.safeModeReason = reason
	at.runtimeHealthMu.Unlock()
	if active && !was && reason != "" {
		at.notifyAlertThrottled("safe_mode", "🛡 Safe mode: "+reason+"\nTrader: "+at.name)
	}
}

func (at *AutoTrader) isSafeMode() bool {
	at.runtimeHealthMu.RLock()
	defer at.runtimeHealthMu.RUnlock()
	return at.safeMode
}

func (at *AutoTrader) safeModeState() (bool, string) {
	at.runtimeHealthMu.RLock()
	defer at.runtimeHealthMu.RUnlock()
	return at.safeMode, at.safeModeReason
}

// RecordRuntimeError persists a last failure for Dashboard / Traders list.
func (at *AutoTrader) RecordRuntimeError(msg string) {
	if at == nil || msg == "" {
		return
	}
	at.runtimeHealthMu.Lock()
	at.lastRuntimeError = msg
	at.lastRuntimeErrorAt = time.Now().UTC()
	at.runtimeHealthMu.Unlock()
}

// ClearRuntimeError clears a previously recorded crash/load failure.
func (at *AutoTrader) ClearRuntimeError() {
	if at == nil {
		return
	}
	at.runtimeHealthMu.Lock()
	at.lastRuntimeError = ""
	at.lastRuntimeErrorAt = time.Time{}
	at.runtimeHealthMu.Unlock()
}

func (at *AutoTrader) runtimeErrorState() (msg string, atTime time.Time) {
	at.runtimeHealthMu.RLock()
	defer at.runtimeHealthMu.RUnlock()
	return at.lastRuntimeError, at.lastRuntimeErrorAt
}
