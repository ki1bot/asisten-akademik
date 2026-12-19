package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

var expoTokenPattern = regexp.MustCompile(
	`^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$`,
)

type pushSettings struct {
	PublicKey  string
	PrivateKey string
	Subject    string
	ExpoToken  string
}

func configuredPush() pushSettings {
	return pushSettings{
		PublicKey:  os.Getenv("VAPID_PUBLIC_KEY"),
		PrivateKey: os.Getenv("VAPID_PRIVATE_KEY"),
		Subject:    os.Getenv("VAPID_SUBJECT"),
		ExpoToken:  os.Getenv("EXPO_ACCESS_TOKEN"),
	}
}

func (p pushSettings) webEnabled() bool {
	return p.PublicKey != "" &&
		p.PrivateKey != "" &&
		p.Subject != ""
}

func validPushEndpoint(endpoint string) bool {
	u, err := url.Parse(endpoint)

	if err != nil || u.Scheme != "https" ||
		u.User != nil || u.Port() != "" ||
		u.Fragment != "" {
		return false
	}

	switch strings.ToLower(u.Hostname()) {
	case "fcm.googleapis.com",
		"updates.push.services.mozilla.com",
		"web.push.apple.com":
		return u.Path != ""
	}

	return false
}

func validPushKey(value string, length int) bool {
	decoded, err := base64.RawURLEncoding.DecodeString(
		strings.TrimRight(value, "="),
	)

	return err == nil && len(decoded) == length
}

func (a *App) pushRouter() *gin.Engine {
	router := a.completeRouter()

	secured := router.Group("/api", a.authMiddleware())

	secured.GET("/push/config", func(c *gin.Context) {
		cfg := configuredPush()

		c.JSON(200, gin.H{
			"webEnabled": cfg.webEnabled(),
			"publicKey":  cfg.PublicKey,
		})
	})

	secured.POST("/push/devices", a.registerPushDevice)
	secured.POST("/push/unregister", a.unregisterPushDevice)

	return router
}

type pushDeviceRequest struct {
	Kind     string            `json:"kind"`
	Endpoint string            `json:"endpoint"`
	Keys     map[string]string `json:"keys"`
}

func (a *App) registerPushDevice(c *gin.Context) {
	var req pushDeviceRequest

	c.Request.Body = http.MaxBytesReader(
		c.Writer, c.Request.Body, 8192,
	)

	if c.ShouldBindJSON(&req) != nil ||
		len(req.Endpoint) > 4096 {
		a.abort(c, 400, "Perangkat tidak valid")
		return
	}

	cfg := configuredPush()

	switch req.Kind {
	case "WEB":
		if !cfg.webEnabled() ||
			!validPushEndpoint(req.Endpoint) ||
			!validPushKey(req.Keys["p256dh"], 65) ||
			!validPushKey(req.Keys["auth"], 16) {
			a.abort(c, 400, "Konfigurasi browser push tidak valid")
			return
		}

	case "EXPO":
		if !expoTokenPattern.MatchString(req.Endpoint) {
			a.abort(c, 400, "Token Expo tidak valid")
			return
		}

		req.Keys = nil

	default:
		a.abort(c, 400, "Jenis perangkat tidak valid")
		return
	}

	user := authUser(c)
	keys, err := json.Marshal(req.Keys)

	if err != nil {
		a.fail(c, err)
		return
	}

	id := uuid.NewString()

	err = a.DB.Session(
		&gorm.Session{Logger: logger.Discard},
	).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`
			DELETE FROM "PushDevice" WHERE endpoint = ?
		`, req.Endpoint).Error; err != nil {
			return err
		}

		return tx.Exec(`
			INSERT INTO "PushDevice" (
				id, "userId", "sessionId", kind, endpoint, keys
			)
			VALUES (?, ?, ?, ?, ?, ?::jsonb)
		`, id, user.UserID, user.SessionID,
			req.Kind, req.Endpoint, string(keys),
		).Error
	})

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(201, gin.H{"id": id})
}

func (a *App) unregisterPushDevice(c *gin.Context) {
	var req struct {
		Endpoint string `json:"endpoint"`
	}

	if c.ShouldBindJSON(&req) != nil {
		a.abort(c, 400, "Perangkat tidak valid")
		return
	}

	user := authUser(c)

	if err := a.DB.Exec(`
		DELETE FROM "PushDevice"
		WHERE endpoint = ? AND "userId" = ? AND "sessionId" = ?
	`, req.Endpoint, user.UserID, user.SessionID).Error; err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(200, gin.H{
		"message": "Push notification dinonaktifkan",
	})
}

func pushHTTPClient() *http.Client {
	return &http.Client{
		Timeout: 12 * time.Second,
		CheckRedirect: func(
			_ *http.Request,
			_ []*http.Request,
		) error {
			return http.ErrUseLastResponse
		},
	}
}

type expoPushResult struct {
	Status  string `json:"status"`
	ID      string `json:"id"`
	Message string `json:"message"`
	Details struct {
		Error string `json:"error"`
	} `json:"details"`
}

func callExpo(
	ctx context.Context,
	cfg pushSettings,
	path string,
	payload any,
	target any,
) error {
	body, err := json.Marshal(payload)

	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		"https://exp.host/--/api/v2/push/"+path,
		bytes.NewReader(body),
	)

	if err != nil {
		return err
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	if cfg.ExpoToken != "" {
		req.Header.Set(
			"Authorization",
			"Bearer "+cfg.ExpoToken,
		)
	}

	resp, err := pushHTTPClient().Do(req)

	if err != nil {
		return err
	}

	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return errors.New("expo push service rejected request")
	}

	return json.NewDecoder(
		io.LimitReader(resp.Body, 1024*1024),
	).Decode(target)
}

func (a *App) queuePushJobs(ctx context.Context) error {
	return a.DB.WithContext(ctx).Exec(`
		INSERT INTO "PushDelivery" (
			"deviceId", "notificationId"
		)
		SELECT d.id, n.id
		FROM "PushDevice" d
		JOIN "Session" s ON s.id = d."sessionId"
			AND s."userId" = d."userId"
		JOIN "Notification" n ON n."userId" = d."userId"
		WHERE s."expiresAt" > (now() AT TIME ZONE 'UTC')
		AND n."createdAt" >= d."createdAt"
		AND n."createdAt" >=
			(now() AT TIME ZONE 'UTC') - interval '1 hour'
		AND n."readAt" IS NULL
		AND NOT EXISTS (
			SELECT 1 FROM "PushDelivery" p
			WHERE p."deviceId" = d.id
			AND p."notificationId" = n.id
		)
		ORDER BY n."createdAt"
		LIMIT 500
		ON CONFLICT DO NOTHING
	`).Error
}

type devicePushJob struct {
	DeviceID       string
	NotificationID string
	Kind           string
	Endpoint       string
	Keys           string
	Receipt        string
	Attempts       int
}

func (a *App) deliverPushJob(
	ctx context.Context,
	cfg pushSettings,
) (bool, error) {
	found := false

	err := a.DB.WithContext(ctx).Session(
		&gorm.Session{Logger: logger.Discard},
	).Transaction(func(tx *gorm.DB) error {
		var job devicePushJob

		result := tx.Raw(`
			SELECT j."deviceId" AS device_id,
				j."notificationId" AS notification_id,
				d.kind, d.endpoint,
				COALESCE(d.keys, '{}'::jsonb)::text AS keys,
				COALESCE(j.receipt, '') AS receipt,
				j.attempts
			FROM "PushDelivery" j
			JOIN "PushDevice" d ON d.id = j."deviceId"
			JOIN "Session" s ON s.id = d."sessionId"
				AND s."userId" = d."userId"
			WHERE j."finishedAt" IS NULL
			AND j."nextAttemptAt" <= (now() AT TIME ZONE 'UTC')
			AND s."expiresAt" > (now() AT TIME ZONE 'UTC')
			ORDER BY j."nextAttemptAt"
			LIMIT 1 FOR UPDATE OF j SKIP LOCKED
		`).Scan(&job)

		if result.Error != nil {
			return result.Error
		}

		if result.RowsAffected == 0 {
			return nil
		}

		found = true

		finish := func() error {
			return tx.Exec(`
				UPDATE "PushDelivery"
				SET "finishedAt" = (now() AT TIME ZONE 'UTC')
				WHERE "deviceId" = ? AND "notificationId" = ?
			`, job.DeviceID, job.NotificationID).Error
		}

		remove := func() error {
			return tx.Exec(`
				DELETE FROM "PushDevice" WHERE id = ?
			`, job.DeviceID).Error
		}

		retry := func(delay time.Duration) error {
			if job.Attempts >= 7 {
				return finish()
			}

			return tx.Exec(`
				UPDATE "PushDelivery"
				SET attempts = attempts + 1,
					"nextAttemptAt" = ?
				WHERE "deviceId" = ? AND "notificationId" = ?
			`,
				time.Now().UTC().Add(delay),
				job.DeviceID,
				job.NotificationID,
			).Error
		}

		title := "KampusHub"
		body := "Anda memiliki notifikasi akademik baru."

		if job.Kind == "WEB" {
			if !cfg.webEnabled() ||
				!validPushEndpoint(job.Endpoint) {
				return finish()
			}

			var keys map[string]string

			if json.Unmarshal([]byte(job.Keys), &keys) != nil {
				return remove()
			}

			payload, err := json.Marshal(map[string]string{
				"title": title,
				"body":  body,
				"url":   "/notifications",
			})

			if err != nil {
				return err
			}

			resp, err := webpush.SendNotificationWithContext(
				ctx,
				payload,
				&webpush.Subscription{
					Endpoint: job.Endpoint,
					Keys: webpush.Keys{
						P256dh: keys["p256dh"],
						Auth:   keys["auth"],
					},
				},
				&webpush.Options{
					HTTPClient:      pushHTTPClient(),
					Subscriber:      cfg.Subject,
					VAPIDPublicKey:  cfg.PublicKey,
					VAPIDPrivateKey: cfg.PrivateKey,
					TTL:             300,
				},
			)

			if err != nil {
				return retry(time.Minute)
			}

			defer resp.Body.Close()

			if resp.StatusCode == 404 || resp.StatusCode == 410 {
				return remove()
			}

			if resp.StatusCode == 429 ||
				resp.StatusCode >= 500 {
				return retry(2 * time.Minute)
			}

			return finish()
		}

		if job.Kind != "EXPO" ||
			!expoTokenPattern.MatchString(job.Endpoint) {
			return remove()
		}

		if job.Receipt == "" {
			var response struct {
				Data expoPushResult `json:"data"`
			}

			err := callExpo(ctx, cfg, "send", map[string]any{
				"to":        job.Endpoint,
				"title":     title,
				"body":      body,
				"sound":     "default",
				"channelId": "academic",
				"ttl":       300,
				"data": map[string]string{
					"notificationId": job.NotificationID,
				},
			}, &response)

			if err != nil {
				return retry(time.Minute)
			}

			if response.Data.Details.Error == "DeviceNotRegistered" {
				return remove()
			}

			if response.Data.Status != "ok" ||
				response.Data.ID == "" {
				if response.Data.Details.Error == "MessageRateExceeded" {
					return retry(2 * time.Minute)
				}

				return finish()
			}

			return tx.Exec(`
				UPDATE "PushDelivery"
				SET receipt = ?, "nextAttemptAt" = ?
				WHERE "deviceId" = ? AND "notificationId" = ?
			`,
				response.Data.ID,
				time.Now().UTC().Add(15*time.Minute),
				job.DeviceID,
				job.NotificationID,
			).Error
		}

		var response struct {
			Data map[string]expoPushResult `json:"data"`
		}

		if err := callExpo(ctx, cfg, "getReceipts", map[string]any{
			"ids": []string{job.Receipt},
		}, &response); err != nil {
			return retry(5 * time.Minute)
		}

		receipt, ok := response.Data[job.Receipt]

		if !ok {
			return retry(5 * time.Minute)
		}

		if receipt.Details.Error == "DeviceNotRegistered" {
			return remove()
		}

		return finish()
	})

	return found, err
}

func (a *App) runPushWorker(
	ctx context.Context,
	cfg pushSettings,
) {
	ticker := time.NewTicker(15 * time.Second)

	defer ticker.Stop()

	for {
		if err := a.queuePushJobs(ctx); err != nil &&
			ctx.Err() == nil {
			log.Print("push queue failed")
		}

		for i := 0; i < 10 && ctx.Err() == nil; i++ {
			found, err := a.deliverPushJob(ctx, cfg)

			if err != nil {
				log.Print("push delivery failed")
				break
			}

			if !found {
				break
			}
		}

		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
