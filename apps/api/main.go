package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func main() {
	cfg := loadConfig()

	mailCfg, err := configuredMail()

	if err != nil {
		log.Fatal(err)
	}

	if cfg.AppEnv == "production" {
		if mailCfg.Address == "" {
			log.Fatal("SMTP configuration is required")
		}

		if len(cfg.JWTAccessSecret) < 32 ||
			len(cfg.JWTRefreshSecret) < 32 ||
			cfg.JWTAccessSecret == cfg.JWTRefreshSecret ||
			strings.HasPrefix(cfg.JWTAccessSecret, "dev-") ||
			strings.HasPrefix(cfg.JWTRefreshSecret, "dev-") {
			log.Fatal("Production JWT secrets are invalid")
		}
	}

	app, err := newApp(cfg)

	if err != nil {
		log.Fatal(err)
	}

	server := &http.Server{
		Addr:              cfg.Host + ":" + cfg.Port,
		Handler:           app.pushRouter(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	workerCtx, stopWorker := context.WithCancel(
		context.Background(),
	)

	defer stopWorker()

	go app.runReminderWorker(workerCtx)

	if mailCfg.Address != "" {
		go app.runMailWorker(workerCtx, mailCfg)
	}

	go app.runPushWorker(workerCtx, configuredPush())

	go func() {
		if err := server.ListenAndServe(); err != nil &&
			!errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()

	stop := make(chan os.Signal, 1)

	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)

	<-stop

	stopWorker()

	ctx, cancel := context.WithTimeout(
		context.Background(),
		10*time.Second,
	)

	defer cancel()

	_ = server.Shutdown(ctx)
}
