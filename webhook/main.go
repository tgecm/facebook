// Dedicated Messenger webhook receiver.
//
// /webhook/messenger forwards Messenger events to the local fb_agent bot so
// auto-replies keep working. /zayapi is a standalone Messenger endpoint: it
// receives and logs events only, with no connection to fb_agent.
package main

import (
	"bytes"
	"crypto/subtle"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"time"
)

var (
	verifyToken = os.Getenv("VERIFY_TOKEN")
	forwardURL  = getenv("FORWARD_URL", "http://127.0.0.1:8002/webhook/agentai")
	logPath     = getenv("LOG_PATH", "/opt/messenger-webhook/events.log")
	port        = getenv("PORT", "8012")
)

func getenv(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func logEvent(line string) {
	f, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		log.Printf("event log open failed: %v", err)
		return
	}
	defer f.Close()
	f.WriteString(time.Now().UTC().Format(time.RFC3339) + " " + line + "\n")
}

type webhookPayload struct {
	Object string `json:"object"`
	Entry  []struct {
		ID        string `json:"id"`
		Messaging []struct {
			Sender struct {
				ID string `json:"id"`
			} `json:"sender"`
			Message  json.RawMessage `json:"message"`
			Postback json.RawMessage `json:"postback"`
		} `json:"messaging"`
		Changes []struct {
			Field string `json:"field"`
		} `json:"changes"`
	} `json:"entry"`
}

func handleMessenger(w http.ResponseWriter, r *http.Request) { handle(w, r, true) }
func handleZayAPI(w http.ResponseWriter, r *http.Request)    { handle(w, r, false) }

func handle(w http.ResponseWriter, r *http.Request, forwardToBot bool) {
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query()
		if q.Get("hub.mode") == "subscribe" && verifyToken != "" &&
			subtle.ConstantTimeCompare([]byte(q.Get("hub.verify_token")), []byte(verifyToken)) == 1 {
			w.WriteHeader(http.StatusOK)
			io.WriteString(w, q.Get("hub.challenge"))
			return
		}
		http.Error(w, "verification failed", http.StatusForbidden)
	case http.MethodPost:
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		var p webhookPayload
		messenger := false
		if json.Unmarshal(body, &p) == nil && p.Object == "page" {
			for _, e := range p.Entry {
				for _, m := range e.Messaging {
					messenger = true
					kind := "messaging"
					if m.Message != nil {
						kind = "message"
					} else if m.Postback != nil {
						kind = "postback"
					}
					logEvent(kind + " page=" + e.ID + " sender=" + m.Sender.ID)
				}
				for _, c := range e.Changes {
					logEvent("other field=" + c.Field + " page=" + e.ID)
				}
			}
		} else {
			logEvent("unparsed payload bytes=" + itoa(len(body)))
		}
		if messenger && forwardToBot {
			forward(body, r.Header.Get("X-Hub-Signature-256"))
		}
		w.WriteHeader(http.StatusOK)
		io.WriteString(w, "EVENT_RECEIVED")
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	digits := []byte{}
	for n > 0 {
		digits = append([]byte{byte('0' + n%10)}, digits...)
		n /= 10
	}
	return string(digits)
}

func forward(body []byte, signature string) {
	req, err := http.NewRequest(http.MethodPost, forwardURL, bytes.NewReader(body))
	if err != nil {
		log.Printf("forward build failed: %v", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if signature != "" {
		req.Header.Set("X-Hub-Signature-256", signature)
	}
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		log.Printf("forward to bot failed: %v", err)
		return
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, resp.Body)
}

func main() {
	if verifyToken == "" {
		log.Fatal("VERIFY_TOKEN is required")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/webhook/messenger", handleMessenger)
	mux.HandleFunc("/zayapi", handleZayAPI)
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "ok")
	})
	log.Printf("messenger webhook listening on 127.0.0.1:%s", port)
	log.Fatal(http.ListenAndServe("127.0.0.1:"+port, mux))
}
