package api

import (
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"strand/internal/logger"
	"strand/internal/messaging"
	"strand/internal/store"

	"github.com/gin-gonic/gin"
)

var errResourceNotFound = errors.New("resource not found")

type resourceField struct {
	Key    string
	Label  string
	Value  string
	Secret bool
}

type resourceDetail struct {
	Title  string
	Type   string
	Fields []resourceField
}

func maskResourceSecret(v string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return ""
	}
	if len(v) <= 8 {
		return "••••"
	}
	return "••••" + v[len(v)-4:]
}

func (s *Service) consoleResourceDetail(c *gin.Context) {
	kind := strings.ToLower(strings.TrimSpace(c.Param("kind")))
	id := strings.TrimSpace(c.Param("id"))
	d, ok := s.loadResourceDetail(c, kind, id)
	if !ok {
		return
	}
	fields := make([]gin.H, 0, len(d.Fields))
	for _, f := range d.Fields {
		value := f.Value
		if f.Secret {
			value = maskResourceSecret(f.Value)
		}
		fields = append(fields, gin.H{
			"key":       f.Key,
			"label":     f.Label,
			"value":     value,
			"secret":    f.Secret,
			"has_value": strings.TrimSpace(f.Value) != "",
		})
	}
	writeJSON(c, http.StatusOK, gin.H{
		"kind":   kind,
		"id":     id,
		"title":  d.Title,
		"type":   d.Type,
		"fields": fields,
	})
}

func (s *Service) consoleResourceReveal(c *gin.Context) {
	kind := strings.ToLower(strings.TrimSpace(c.Param("kind")))
	id := strings.TrimSpace(c.Param("id"))
	var body struct {
		Field string `json:"field"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || strings.TrimSpace(body.Field) == "" {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "field required"})
		return
	}
	field := strings.TrimSpace(body.Field)
	d, ok := s.loadResourceDetail(c, kind, id)
	if !ok {
		return
	}
	for _, f := range d.Fields {
		if f.Key != field {
			continue
		}
		if !f.Secret {
			writeJSON(c, http.StatusBadRequest, gin.H{"error": "field is not a secret"})
			return
		}
		if strings.TrimSpace(f.Value) == "" {
			writeJSON(c, http.StatusNotFound, gin.H{"error": "field is not set"})
			return
		}
		logger.Infof("resources: user %s revealed %s/%s field %q", currentUserID(c), kind, id, field)
		writeJSON(c, http.StatusOK, gin.H{"field": field, "value": f.Value})
		return
	}
	writeJSON(c, http.StatusNotFound, gin.H{"error": "unknown field"})
}

// loadResourceDetail writes the error response itself and returns ok=false on failure.
func (s *Service) loadResourceDetail(c *gin.Context, kind, id string) (*resourceDetail, bool) {
	st := s.eng.Store()
	if st == nil {
		writeErr(c, http.StatusServiceUnavailable, errStoreUnavailable)
		return nil, false
	}
	if kind == "" || id == "" {
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "kind and id required"})
		return nil, false
	}
	userID := currentUserID(c)
	var (
		d   *resourceDetail
		err error
	)
	switch kind {
	case store.ResourceKindModel:
		d, err = modelResourceDetail(st, userID, id)
	case store.ResourceKindExchange:
		d, err = exchangeResourceDetail(st, userID, id)
	case store.ResourceKindPlatform:
		d, err = platformResourceDetail(st, userID, id)
	case store.ResourceKindAgent:
		d, err = agentResourceDetail(st, userID, id)
	default:
		writeJSON(c, http.StatusBadRequest, gin.H{"error": "unknown kind (model|agent|platform|exchange)"})
		return nil, false
	}
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, errResourceNotFound) {
			status = http.StatusNotFound
		}
		writeJSON(c, status, gin.H{"error": err.Error()})
		return nil, false
	}
	return d, true
}

func modelResourceDetail(st *store.Store, userID, id string) (*resourceDetail, error) {
	m, err := st.AIModel().Get(userID, id)
	if err != nil || m == nil {
		return nil, fmt.Errorf("%w: model %s", errResourceNotFound, id)
	}
	return &resourceDetail{
		Title: m.Name,
		Type:  m.Provider,
		Fields: []resourceField{
			{Key: "provider", Label: "Provider", Value: m.Provider},
			{Key: "name", Label: "Name", Value: m.Name},
			{Key: "custom_model_name", Label: "Model name", Value: m.CustomModelName},
			{Key: "custom_api_url", Label: "Base URL", Value: m.CustomAPIURL},
			{Key: "api_key", Label: "API Key", Value: string(m.APIKey), Secret: true},
		},
	}, nil
}

func exchangeResourceDetail(st *store.Store, userID, id string) (*resourceDetail, error) {
	ex, err := st.Exchange().GetByID(userID, id)
	if err != nil || ex == nil {
		return nil, fmt.Errorf("%w: exchange %s", errResourceNotFound, id)
	}
	exType := strings.ToLower(strings.TrimSpace(ex.ExchangeType))
	fields := []resourceField{
		{Key: "exchange_type", Label: "Exchange", Value: ex.ExchangeType},
		{Key: "account_name", Label: "Account name", Value: ex.AccountName},
		{Key: "testnet", Label: "Testnet", Value: strconv.FormatBool(ex.Testnet)},
	}
	switch exType {
	case "hyperliquid":
		fields = append(fields,
			resourceField{Key: "hyperliquid_wallet_addr", Label: "Wallet address", Value: ex.HyperliquidWalletAddr},
			resourceField{Key: "api_key", Label: "Agent private key", Value: string(ex.APIKey), Secret: true},
		)
		if strings.TrimSpace(string(ex.SecretKey)) != "" {
			fields = append(fields, resourceField{Key: "secret_key", Label: "Secret key", Value: string(ex.SecretKey), Secret: true})
		}
	case "aster":
		fields = append(fields,
			resourceField{Key: "aster_user", Label: "User address", Value: ex.AsterUser},
			resourceField{Key: "aster_signer", Label: "Signer address", Value: ex.AsterSigner},
			resourceField{Key: "aster_private_key", Label: "Signer private key", Value: string(ex.AsterPrivateKey), Secret: true},
		)
	case "lighter":
		fields = append(fields,
			resourceField{Key: "lighter_wallet_addr", Label: "Wallet address", Value: ex.LighterWalletAddr},
			resourceField{Key: "lighter_private_key", Label: "Wallet private key", Value: string(ex.LighterPrivateKey), Secret: true},
			resourceField{Key: "lighter_api_key_private_key", Label: "API key private key", Value: string(ex.LighterAPIKeyPrivateKey), Secret: true},
			resourceField{Key: "lighter_api_key_index", Label: "API key index", Value: strconv.Itoa(ex.LighterAPIKeyIndex)},
		)
	default:
		fields = append(fields,
			resourceField{Key: "api_key", Label: "API Key", Value: string(ex.APIKey), Secret: true},
			resourceField{Key: "secret_key", Label: "Secret Key", Value: string(ex.SecretKey), Secret: true},
		)
		if exchangeNeedsPassphrase(exType) || strings.TrimSpace(string(ex.Passphrase)) != "" {
			fields = append(fields, resourceField{Key: "passphrase", Label: "Passphrase", Value: string(ex.Passphrase), Secret: true})
		}
	}
	title := ex.AccountName
	if strings.TrimSpace(ex.Name) != "" {
		title = ex.Name + " · " + ex.AccountName
	}
	return &resourceDetail{Title: title, Type: ex.ExchangeType, Fields: fields}, nil
}

func exchangeNeedsPassphrase(exType string) bool {
	switch exType {
	case "okx", "bitget", "kucoin":
		return true
	}
	return false
}

func platformResourceDetail(st *store.Store, userID, id string) (*resourceDetail, error) {
	ch, err := st.Messaging().GetChannel(userID, id)
	if err != nil || ch == nil {
		return nil, fmt.Errorf("%w: platform %s", errResourceNotFound, id)
	}
	creds, err := ch.CredentialMap()
	if err != nil {
		return nil, err
	}
	fields := []resourceField{
		{Key: "platform_type", Label: "Platform", Value: ch.PlatformType},
		{Key: "name", Label: "Name", Value: ch.Name},
	}
	seen := map[string]bool{}
	for _, p := range messaging.SupportedPlatforms() {
		if !strings.EqualFold(p.Type, ch.PlatformType) {
			continue
		}
		for _, f := range p.Fields {
			seen[f.Key] = true
			fields = append(fields, resourceField{
				Key:    "cred." + f.Key,
				Label:  f.Label,
				Value:  creds[f.Key],
				Secret: f.Secret || looksLikeSecretKey(f.Key),
			})
		}
		break
	}
	extra := make([]string, 0, len(creds))
	for k := range creds {
		if !seen[k] {
			extra = append(extra, k)
		}
	}
	sort.Strings(extra)
	for _, k := range extra {
		fields = append(fields, resourceField{
			Key:    "cred." + k,
			Label:  k,
			Value:  creds[k],
			Secret: looksLikeSecretKey(k),
		})
	}
	fields = append(fields,
		resourceField{Key: "bound_peer", Label: "Alert target", Value: ch.BoundPeer},
		resourceField{Key: "allow_from", Label: "Allow from", Value: ch.AllowFrom},
		resourceField{Key: "chat_enabled", Label: "Chat", Value: strconv.FormatBool(ch.ChatEnabled)},
		resourceField{Key: "alerts_enabled", Label: "Alerts", Value: strconv.FormatBool(ch.AlertsEnabled)},
		resourceField{Key: "enabled", Label: "Enabled", Value: strconv.FormatBool(ch.Enabled)},
	)
	return &resourceDetail{Title: ch.Name, Type: ch.PlatformType, Fields: fields}, nil
}

func looksLikeSecretKey(k string) bool {
	k = strings.ToLower(k)
	for _, needle := range []string{"token", "secret", "password", "key"} {
		if strings.Contains(k, needle) {
			return true
		}
	}
	return false
}

func agentResourceDetail(st *store.Store, userID, id string) (*resourceDetail, error) {
	known := false
	for _, name := range messaging.Agents() {
		if strings.EqualFold(name, id) {
			id = name
			known = true
			break
		}
	}
	if !known {
		return nil, fmt.Errorf("%w: agent %s", errResourceNotFound, id)
	}
	ws, _ := st.Messaging().GetWorkspace(userID)
	active := ws != nil && strings.EqualFold(strings.TrimSpace(ws.AgentType), id)
	fields := []resourceField{
		{Key: "agent_type", Label: "Agent", Value: id},
		{Key: "active", Label: "Active", Value: strconv.FormatBool(active)},
	}
	if active {
		fields = append(fields,
			resourceField{Key: "agent_model", Label: "Model", Value: ws.AgentModel},
			resourceField{Key: "work_dir", Label: "Work dir", Value: ws.WorkDir},
		)
	}
	return &resourceDetail{Title: id, Type: id, Fields: fields}, nil
}
