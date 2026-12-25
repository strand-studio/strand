package hyperliquid

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
)

// BookLevel is one public L2 price level.
type BookLevel struct {
	Px string `json:"px"`
	Sz string `json:"sz"`
}

type l2BookResponse struct {
	Coin   string        `json:"coin"`
	Levels [][]BookLevel `json:"levels"`
}

// GetL2Book fetches the public order book for a coin (BTC, xyz:TSLA, …).
func (c *Client) GetL2Book(ctx context.Context, coin string) (bids, asks []BookLevel, err error) {
	coin = FormatCoinForAPI(coin)
	reqBody, err := json.Marshal(map[string]string{"type": "l2Book", "coin": coin})
	if err != nil {
		return nil, nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.apiURL, bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, nil, fmt.Errorf("hyperliquid l2Book status %d: %s", resp.StatusCode, string(body))
	}
	var raw l2BookResponse
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, nil, err
	}
	if len(raw.Levels) < 2 {
		return nil, nil, fmt.Errorf("hyperliquid l2Book missing sides")
	}
	return raw.Levels[0], raw.Levels[1], nil
}
