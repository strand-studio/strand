package nofxos

// ResolveClient returns a nofxos data client. The upstream endpoints are only
// reachable through a paid gateway, which Strand does not ship, so every
// request fails soft with ErrUnavailable and callers degrade to empty data.
func ResolveClient() *Client {
	return NewClient(DefaultBaseURL, DefaultAuthKey)
}
