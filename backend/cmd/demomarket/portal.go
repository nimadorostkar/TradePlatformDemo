package main

import (
	"net/http"
	"os"
	"strings"
)

// What this deployment of the client portal can offer, read once from the
// environment. The client area asks for it (GET /client-api/config, public)
// instead of assuming: a page for something that is not set up says so
// rather than showing a form that cannot work.

type portalConfig struct {
	// MT5 desktop and mobile apps can connect only when the broker's own MT5
	// server is behind the platform. This simulator answers the MT5 Web API
	// for the gateway but is not an MT5 server the apps can log in to.
	MT5Available bool   `json:"mt5Available"`
	MT5Server    string `json:"mt5Server"`
	SupportEmail string `json:"supportEmail"`
}

func loadPortalConfig() portalConfig {
	server := strings.TrimSpace(os.Getenv("MT5_SERVER_NAME"))
	if server == "" {
		server = "Demo-MT5"
	}
	return portalConfig{
		MT5Available: os.Getenv("MT5_PLATFORM_AVAILABLE") == "true",
		MT5Server:    server,
		SupportEmail: strings.TrimSpace(os.Getenv("SUPPORT_EMAIL")),
	}
}

var portal = loadPortalConfig()

func mountPortalConfig(mux *http.ServeMux, write func(http.ResponseWriter, int, any)) {
	mux.HandleFunc("/client-api/config", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		write(w, http.StatusOK, portal)
	})
}
