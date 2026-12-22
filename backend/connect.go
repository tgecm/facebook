package main

// One-click Page connect via Facebook Login (OAuth).
//
// Flow: signed-in admin clicks Connect Page -> Facebook dialog grants
// pages_show_list, pages_messaging, pages_manage_metadata -> callback
// exchanges the code server-side, lists the Pages the admin manages,
// and the admin picks one. The Page token is stored encrypted and
// never sent to the browser. The app secret comes from FB_APP_SECRET
// or, when that is unset, from an encrypted settings row the admin
// saves once through the console.

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

func connectRedirectURI() string {
	if v := os.Getenv("CONNECT_REDIRECT_URI"); v != "" {
		return v
	}
	return "https://agent.onlinezay.com/api/connect/callback"
}

func appSecret() string {
	if cfg.AppSecret != "" {
		return cfg.AppSecret
	}
	if db == nil {
		return ""
	}
	var enc []byte
	if err := db.QueryRow(`SELECT value FROM settings WHERE key = 'fb_app_secret'`).Scan(&enc); err != nil {
		return ""
	}
	secret, err := decryptToken(enc)
	if err != nil {
		return ""
	}
	return secret
}

func handleConnectStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"secret_set": appSecret() != ""})
}

func handleConnectSecret(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed.")
		return
	}
	var body struct {
		Secret string `json:"secret"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid request.")
		return
	}
	secret := strings.TrimSpace(body.Secret)
	if len(secret) < 16 || len(secret) > 256 {
		writeErr(w, http.StatusBadRequest, "That does not look like an app secret.")
		return
	}
	// Verify the secret against Meta before saving, so a wrong paste
	// (another app's secret, the app ID) fails here with a clear error
	// instead of breaking the connect flow later.
	q := url.Values{
		"grant_type":    {"client_credentials"},
		"client_id":     {cfg.AppID},
		"client_secret": {secret},
	}
	status, data, err := graphGetRaw("/oauth/access_token?" + q.Encode())
	if err != nil || status != http.StatusOK {
		log.Printf("app secret check failed: status %d err %v graph %s", status, err, graphErrorText(data))
		writeErr(w, http.StatusBadRequest, "Meta rejected that app secret. Copy it again from the SarPyan app Basic settings.")
		return
	}
	enc, err := encryptToken(secret)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not save the secret.")
		return
	}
	if _, err := db.Exec(`INSERT INTO settings(key, value) VALUES('fb_app_secret', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, enc); err != nil {
		log.Printf("save app secret failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "Could not save the secret.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"secret_set": true})
}

// OAuth state values, valid for ten minutes, single use.
var connectStates = struct {
	sync.Mutex
	m map[string]time.Time
}{m: map[string]time.Time{}}

func randomHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return ""
	}
	return hex.EncodeToString(b)
}

func handleConnectStart(w http.ResponseWriter, r *http.Request) {
	if appSecret() == "" {
		writeErr(w, http.StatusConflict, "App secret is not set yet.")
		return
	}
	state := randomHex(16)
	connectStates.Lock()
	connectStates.m[state] = time.Now().Add(10 * time.Minute)
	connectStates.Unlock()
	q := url.Values{
		"client_id":     {cfg.AppID},
		"redirect_uri":  {connectRedirectURI()},
		"scope":         {"pages_show_list,pages_messaging,pages_manage_metadata"},
		"state":         {state},
		"response_type": {"code"},
	}
	http.Redirect(w, r, "https://www.facebook.com/v27.0/dialog/oauth?"+q.Encode(), http.StatusFound)
}

type pendingPage struct {
	ID       string
	Name     string
	Category string
	Picture  string
	Token    string
}

// Pages awaiting the admin's pick, keyed by a random id in a cookie.
var pendingConnects = struct {
	sync.Mutex
	m map[string]struct {
		pages []pendingPage
		at    time.Time
	}
}{m: map[string]struct {
	pages []pendingPage
	at    time.Time
}{}}

func graphGetRaw(path string) (int, []byte, error) {
	resp, err := http.Get(graphBase + path)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	return resp.StatusCode, data, err
}

func handleConnectCallback(w http.ResponseWriter, r *http.Request) {
	fail := func(reason string) {
		http.Redirect(w, r, "/?connect=error&reason="+url.QueryEscape(reason), http.StatusFound)
	}
	state := r.URL.Query().Get("state")
	connectStates.Lock()
	exp, ok := connectStates.m[state]
	delete(connectStates.m, state)
	connectStates.Unlock()
	if !ok || time.Now().After(exp) {
		fail("state")
		return
	}
	code := r.URL.Query().Get("code")
	if code == "" {
		fail("denied")
		return
	}
	secret := appSecret()
	if secret == "" {
		fail("secret")
		return
	}
	// Code -> short-lived user token.
	q := url.Values{
		"client_id":     {cfg.AppID},
		"redirect_uri":  {connectRedirectURI()},
		"client_secret": {secret},
		"code":          {code},
	}
	status, data, err := graphGetRaw("/oauth/access_token?" + q.Encode())
	if err != nil || status != http.StatusOK {
		log.Printf("connect token exchange failed: status %d err %v graph %s", status, err, graphErrorText(data))
		fail("exchange")
		return
	}
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if json.Unmarshal(data, &tok) != nil || tok.AccessToken == "" {
		fail("exchange")
		return
	}
	userToken := tok.AccessToken
	// Short-lived -> long-lived user token (best effort; Page tokens
	// from a long-lived user token do not expire).
	q2 := url.Values{
		"grant_type":        {"fb_exchange_token"},
		"client_id":         {cfg.AppID},
		"client_secret":     {secret},
		"fb_exchange_token": {userToken},
	}
	if status, data, err := graphGetRaw("/oauth/access_token?" + q2.Encode()); err == nil && status == http.StatusOK {
		var long struct {
			AccessToken string `json:"access_token"`
		}
		if json.Unmarshal(data, &long) == nil && long.AccessToken != "" {
			userToken = long.AccessToken
		}
	}
	// Pages the admin manages, with their Page tokens.
	status, data, err = graphRequestToken(userToken, http.MethodGet,
		"/me/accounts?fields="+url.QueryEscape("id,name,access_token,category,picture{url}")+"&limit=100", nil)
	if err != nil || status != http.StatusOK {
		log.Printf("connect list pages failed: status %d err %v graph %s", status, err, graphErrorText(data))
		fail("pages")
		return
	}
	var g struct {
		Data []struct {
			ID          string `json:"id"`
			Name        string `json:"name"`
			AccessToken string `json:"access_token"`
			Category    string `json:"category"`
			Picture     struct {
				Data struct {
					URL string `json:"url"`
				} `json:"data"`
			} `json:"picture"`
		} `json:"data"`
	}
	if json.Unmarshal(data, &g) != nil || len(g.Data) == 0 {
		fail("nopages")
		return
	}
	pages := make([]pendingPage, 0, len(g.Data))
	for _, p := range g.Data {
		pages = append(pages, pendingPage{
			ID: p.ID, Name: p.Name, Category: p.Category,
			Picture: p.Picture.Data.URL, Token: p.AccessToken,
		})
	}
	pickID := randomHex(16)
	pendingConnects.Lock()
	pendingConnects.m[pickID] = struct {
		pages []pendingPage
		at    time.Time
	}{pages, time.Now()}
	pendingConnects.Unlock()
	http.SetCookie(w, &http.Cookie{
		Name: "connect_pick", Value: pickID, Path: "/",
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode,
		MaxAge: 600,
	})
	http.Redirect(w, r, "/?connect=pick", http.StatusFound)
}

func pendingForRequest(r *http.Request) (string, []pendingPage) {
	c, err := r.Cookie("connect_pick")
	if err != nil || c.Value == "" {
		return "", nil
	}
	pendingConnects.Lock()
	defer pendingConnects.Unlock()
	e, ok := pendingConnects.m[c.Value]
	if !ok || time.Since(e.at) > 10*time.Minute {
		return "", nil
	}
	return c.Value, e.pages
}

func handleConnectPages(w http.ResponseWriter, r *http.Request) {
	_, pages := pendingForRequest(r)
	out := make([]map[string]any, 0, len(pages))
	for _, p := range pages {
		out = append(out, map[string]any{
			"id": p.ID, "name": p.Name, "category": p.Category, "picture_url": p.Picture,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"pages": out})
}

func handleConnectSelect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed.")
		return
	}
	var body struct {
		PageID string `json:"page_id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil || !validID(body.PageID) {
		writeErr(w, http.StatusBadRequest, "Invalid request.")
		return
	}
	pickID, pages := pendingForRequest(r)
	var chosen *pendingPage
	for i := range pages {
		if pages[i].ID == body.PageID {
			chosen = &pages[i]
			break
		}
	}
	if chosen == nil {
		writeErr(w, http.StatusNotFound, "That Page is not in the connect list. Try Connect Page again.")
		return
	}
	v, err := validateTokenLive(chosen.Token)
	if err != nil || !v.CanSave {
		log.Printf("connect validate failed: %v", err)
		writeErr(w, http.StatusBadRequest, "Meta did not accept that Page token. Try Connect Page again.")
		return
	}
	if err := upsertPage(v, chosen.Token); err != nil {
		log.Printf("connect save page failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "Could not save the Page.")
		return
	}
	// Subscribe the Page to the app webhook so Messenger events flow.
	form := url.Values{"subscribed_fields": {strings.Join(webhookFields, ",")}}
	if status, data, err := graphRequestToken(chosen.Token, http.MethodPost, "/"+chosen.ID+"/subscribed_apps", form); err != nil || status != http.StatusOK {
		log.Printf("connect webhook subscribe failed: status %d err %v graph %s", status, err, graphErrorText(data))
	}
	pendingConnects.Lock()
	delete(pendingConnects.m, pickID)
	pendingConnects.Unlock()
	http.SetCookie(w, &http.Cookie{
		Name: "connect_pick", Value: "", Path: "/",
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: -1,
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"page": map[string]any{"id": v.Page.ID, "name": v.Page.Name},
	})
}

// handleDisconnectPage removes a connected Page and its stored token
// from the console. It does not change anything on Meta's side.
func handleDisconnectPage(w http.ResponseWriter, r *http.Request, pageID string) {
	if r.Method != http.MethodDelete {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed.")
		return
	}
	res, err := db.Exec(`DELETE FROM pages WHERE page_id = ?`, pageID)
	if err != nil {
		log.Printf("disconnect page failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "Could not disconnect the Page.")
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		writeErr(w, http.StatusNotFound, "That Page is not connected.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"disconnected": pageID})
}

// handleConnectToken connects a Page from a pasted Page access token:
// validate it live, store it encrypted, subscribe the webhook.
func handleConnectToken(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed.")
		return
	}
	var body struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "Invalid request.")
		return
	}
	token := strings.TrimSpace(body.Token)
	if len(token) < 20 {
		writeErr(w, http.StatusBadRequest, "Paste the full Page access token.")
		return
	}
	v, err := validateTokenLive(token)
	if err != nil {
		log.Printf("paste token validate failed: %v", err)
		writeErr(w, http.StatusBadRequest, "Meta did not accept that token. Generate a fresh Page access token and paste it again.")
		return
	}
	if !v.CanSave {
		writeErr(w, http.StatusBadRequest, "That token is missing pages_messaging. Generate it with Messenger permissions.")
		return
	}
	if err := upsertPage(v, token); err != nil {
		log.Printf("paste token save page failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "Could not save the Page.")
		return
	}
	form := url.Values{"subscribed_fields": {strings.Join(webhookFields, ",")}}
	if status, data, err := graphRequestToken(token, http.MethodPost, "/"+v.Page.ID+"/subscribed_apps", form); err != nil || status != http.StatusOK {
		log.Printf("paste token webhook subscribe failed: status %d err %v graph %s", status, err, graphErrorText(data))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"page": map[string]any{"id": v.Page.ID, "name": v.Page.Name},
	})
}
