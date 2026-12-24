package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
)

// Message represents a conversation message.
type Message struct {
	Role             string     `json:"role"` // "system", "user", "assistant", "tool"
	Content          string     `json:"content,omitempty"`
	ReasoningContent string     `json:"reasoning_content,omitempty"`
	ToolCalls        []ToolCall `json:"tool_calls,omitempty"`
	ToolCallID       string     `json:"tool_call_id,omitempty"`
}

// ToolCall is a single function call requested by the LLM.
type ToolCall struct {
	ID       string           `json:"id"`       // Unique call ID (e.g. "call_abc123")
	Type     string           `json:"type"`     // Always "function"
	Function ToolCallFunction `json:"function"` // Function name and JSON-serialised arguments
	// ExtraContent is provider-specific metadata that must be echoed back
	// verbatim (Gemini's OpenAI-compatible API puts thought_signature here and
	// rejects the follow-up turn without it).
	ExtraContent json.RawMessage `json:"extra_content,omitempty"`
}

// ToolCallFunction holds the function name and raw JSON arguments string.
type ToolCallFunction struct {
	Name      string `json:"name"`      // Function name
	Arguments string `json:"arguments"` // JSON-encoded argument object
}

// LLMResponse is returned by CallWithRequestFull and carries both the assistant
// text reply (Content) and any structured tool calls (ToolCalls).
// Exactly one of the two fields will be non-empty for a well-formed response.
type LLMResponse struct {
	Content          string     // Plain-text reply (final answer)
	ReasoningContent string     // Thinking-model reasoning content
	ToolCalls        []ToolCall // Structured tool invocations
	FinishReason     string     // Provider stop reason, e.g. stop / length / tool_calls
}

// TruncatedCompletionError reports a reply that hit the completion budget
// before the model finished. Callers retry rather than treating the partial
// text as a finished Autopilot decision.
func TruncatedCompletionError(r *LLMResponse) error {
	if r == nil {
		return nil
	}
	reason := strings.ToLower(strings.TrimSpace(r.FinishReason))
	if reason == "length" || reason == "max_tokens" {
		return fmt.Errorf("truncated completion: finish_reason=%s", r.FinishReason)
	}
	if looksTruncatedTaggedReply(r.Content) {
		return fmt.Errorf("truncated completion: tagged reply ended before closing tag")
	}
	return nil
}

func looksTruncatedTaggedReply(s string) bool {
	if strings.Contains(s, "<reasoning>") && !strings.Contains(s, "</reasoning>") {
		return true
	}
	if strings.Contains(s, "<decision>") && !strings.Contains(s, "</decision>") {
		return true
	}
	return false
}

// Tool represents a tool/function that AI can call
type Tool struct {
	Type     string      `json:"type"`     // Usually "function"
	Function FunctionDef `json:"function"` // Function definition
}

// FunctionDef function definition
type FunctionDef struct {
	Name        string         `json:"name"`                  // Function name
	Description string         `json:"description,omitempty"` // Function description
	Parameters  map[string]any `json:"parameters,omitempty"`  // Parameter schema (JSON Schema)
}

// Request AI API request (supports advanced features)
type Request struct {
	// Basic fields
	Model    string    `json:"model"`            // Model name
	Messages []Message `json:"messages"`         // Conversation message list
	Stream   bool      `json:"stream,omitempty"` // Whether to stream response

	// Optional parameters (for fine-grained control)
	Temperature      *float64 `json:"temperature,omitempty"`       // Temperature (0-2), controls randomness
	MaxTokens        *int     `json:"max_tokens,omitempty"`        // Maximum token count
	TopP             *float64 `json:"top_p,omitempty"`             // Nucleus sampling parameter (0-1)
	FrequencyPenalty *float64 `json:"frequency_penalty,omitempty"` // Frequency penalty (-2 to 2)
	PresencePenalty  *float64 `json:"presence_penalty,omitempty"`  // Presence penalty (-2 to 2)
	Stop             []string `json:"stop,omitempty"`              // Stop sequences

	// Advanced features
	Tools      []Tool `json:"tools,omitempty"`       // Available tools list
	ToolChoice string `json:"tool_choice,omitempty"` // Tool choice strategy ("auto", "none", {"type": "function", "function": {"name": "xxx"}})

	// Context for cancellation; not serialized.
	Ctx context.Context `json:"-"`
}

// NewMessage creates a message
func NewMessage(role, content string) Message {
	return Message{
		Role:    role,
		Content: content,
	}
}

// NewSystemMessage creates a system message
func NewSystemMessage(content string) Message {
	return Message{
		Role:    "system",
		Content: content,
	}
}

// NewUserMessage creates a user message
func NewUserMessage(content string) Message {
	return Message{
		Role:    "user",
		Content: content,
	}
}

// NewAssistantMessage creates an assistant message
func NewAssistantMessage(content string) Message {
	return Message{
		Role:    "assistant",
		Content: content,
	}
}
