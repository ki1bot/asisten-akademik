package main

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"errors"
	"io"
	"log"
	"mime"
	"net"
	"net/smtp"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type mailSettings struct {
	Address  string
	From     string
	Username string
	Password string
}

func configuredMail() (mailSettings, error) {
	cfg := mailSettings{
		Address:  os.Getenv("SMTP_ADDR"),
		From:     os.Getenv("SMTP_FROM"),
		Username: os.Getenv("SMTP_USER"),
		Password: os.Getenv("SMTP_PASSWORD"),
	}

	if cfg.Address == "" && cfg.From == "" &&
		cfg.Username == "" && cfg.Password == "" {
		return cfg, nil
	}

	if _, _, err := net.SplitHostPort(cfg.Address); err != nil ||
		!validEmail(cfg.From) ||
		(cfg.Username == "") != (cfg.Password == "") {
		return cfg, errors.New("invalid SMTP configuration")
	}

	return cfg, nil
}

func (a *App) mailCipher() (cipher.AEAD, error) {
	key := sha256.Sum256(
		[]byte("kampushub/mail/v1:" + a.Config.JWTAccessSecret),
	)

	block, err := aes.NewCipher(key[:])

	if err != nil {
		return nil, err
	}

	return cipher.NewGCM(block)
}

func (a *App) enqueueMail(
	tx *gorm.DB,
	userID, key, subject, body string,
	expires time.Time,
) error {
	aead, err := a.mailCipher()

	if err != nil {
		return err
	}

	id := uuid.NewString()
	nonce := make([]byte, aead.NonceSize())

	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return err
	}

	encrypted := aead.Seal(
		nonce,
		nonce,
		[]byte(body),
		[]byte(id+"|"+userID+"|"+subject),
	)

	return tx.Session(
		&gorm.Session{Logger: logger.Discard},
	).Exec(`
		INSERT INTO "MailJob" (
			id, "userId", "dedupKey", subject, body, "expiresAt"
		)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT ("dedupKey") DO NOTHING
	`, id, userID, key, subject, encrypted, expires.UTC()).Error
}

func smtpDeliver(
	cfg mailSettings,
	recipient, subject, body string,
) error {
	if !validEmail(recipient) || !validEmail(cfg.From) {
		return errors.New("invalid mail address")
	}

	host, port, err := net.SplitHostPort(cfg.Address)

	if err != nil {
		return err
	}

	tlsCfg := &tls.Config{
		ServerName: host,
		MinVersion: tls.VersionTLS12,
	}

	dialer := &net.Dialer{
		Timeout: 8 * time.Second,
	}

	var connection net.Conn

	if port == "465" {
		connection, err = tls.DialWithDialer(
			dialer,
			"tcp",
			cfg.Address,
			tlsCfg,
		)
	} else {
		connection, err = dialer.Dial("tcp", cfg.Address)
	}

	if err != nil {
		return err
	}

	defer connection.Close()

	if err := connection.SetDeadline(
		time.Now().Add(12 * time.Second),
	); err != nil {
		return err
	}

	client, err := smtp.NewClient(connection, host)

	if err != nil {
		return err
	}

	defer client.Close()

	if port != "465" {
		if ok, _ := client.Extension("STARTTLS"); !ok {
			return errors.New("SMTP server does not support TLS")
		}

		if err := client.StartTLS(tlsCfg); err != nil {
			return err
		}
	}

	if cfg.Username != "" {
		err := client.Auth(
			smtp.PlainAuth("", cfg.Username, cfg.Password, host),
		)

		if err != nil {
			return err
		}
	}

	if err := client.Mail(cfg.From); err != nil {
		return err
	}

	if err := client.Rcpt(recipient); err != nil {
		return err
	}

	writer, err := client.Data()

	if err != nil {
		return err
	}

	subject = strings.NewReplacer(
		"\r", " ",
		"\n", " ",
	).Replace(subject)

	body = strings.ReplaceAll(
		strings.ReplaceAll(body, "\r\n", "\n"),
		"\r",
		"\n",
	)

	message := "From: " + cfg.From + "\r\n" +
		"To: " + recipient + "\r\n" +
		"Subject: " + mime.QEncoding.Encode("UTF-8", subject) + "\r\n" +
		"MIME-Version: 1.0\r\n" +
		"Content-Type: text/plain; charset=UTF-8\r\n" +
		"Content-Transfer-Encoding: 8bit\r\n\r\n" +
		strings.ReplaceAll(body, "\n", "\r\n") + "\r\n"

	if _, err := io.WriteString(writer, message); err != nil {
		return err
	}

	if err := writer.Close(); err != nil {
		return err
	}

	_ = client.Quit()

	return nil
}

func (a *App) queueReminderEmails(
	ctx context.Context,
) error {
	type candidate struct {
		ID      string
		UserID  string
		Title   string
		Message string
	}

	var rows []candidate

	db := a.DB.WithContext(ctx).Session(
		&gorm.Session{Logger: logger.Discard},
	)

	err := db.Raw(`
		SELECT n.id, n."userId" AS user_id, n.title, n.message
		FROM "Notification" n
		JOIN "AccountPreference" p
			ON p."userId" = n."userId"
			AND p."emailReminder"
		JOIN "User" u
			ON u.id = n."userId"
			AND u."emailVerifiedAt" IS NOT NULL
		WHERE n.type IN ('ASSIGNMENT', 'EXAM', 'SCHEDULE')
		AND n."createdAt" >=
			(now() AT TIME ZONE 'UTC') - interval '1 hour'
		AND NOT EXISTS (
			SELECT 1 FROM "MailJob" j
			WHERE j."dedupKey" = 'reminder:' || n.id
		)
		ORDER BY n."createdAt"
		LIMIT 100
	`).Scan(&rows).Error

	if err != nil {
		return err
	}

	for _, row := range rows {
		err := a.enqueueMail(
			db,
			row.UserID,
			"reminder:"+row.ID,
			row.Title,
			row.Message,
			time.Now().Add(time.Hour),
		)

		if err != nil {
			return err
		}
	}

	return nil
}

func (a *App) deliverMailJob(
	ctx context.Context,
	cfg mailSettings,
) (bool, error) {
	type job struct {
		ID       string
		UserID   string
		Subject  string
		Email    string
		Body     []byte
		Attempts int
	}

	found := false

	err := a.DB.WithContext(ctx).Session(
		&gorm.Session{Logger: logger.Discard},
	).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`
			UPDATE "MailJob"
			SET body = ''::bytea,
				"finishedAt" = (now() AT TIME ZONE 'UTC')
			WHERE "finishedAt" IS NULL
			AND "expiresAt" <= (now() AT TIME ZONE 'UTC')
		`).Error; err != nil {
			return err
		}

		var item job

		result := tx.Raw(`
			SELECT j.id, j."userId" AS user_id,
				j.subject, j.body, j.attempts, u.email
			FROM "MailJob" j
			JOIN "User" u ON u.id = j."userId"
			WHERE j."finishedAt" IS NULL
			AND j."nextAttemptAt" <= (now() AT TIME ZONE 'UTC')
			AND j."expiresAt" > (now() AT TIME ZONE 'UTC')
			ORDER BY j."nextAttemptAt"
			LIMIT 1
			FOR UPDATE OF j SKIP LOCKED
		`).Scan(&item)

		if result.Error != nil {
			return result.Error
		}

		if result.RowsAffected == 0 {
			return nil
		}

		found = true

		aead, err := a.mailCipher()

		if err != nil {
			return err
		}

		var sendErr error

		if len(item.Body) < aead.NonceSize() {
			sendErr = errors.New("invalid encrypted message")
		} else {
			data, err := aead.Open(
				nil,
				item.Body[:aead.NonceSize()],
				item.Body[aead.NonceSize():],
				[]byte(item.ID+"|"+item.UserID+"|"+item.Subject),
			)

			if err != nil {
				sendErr = err
			} else {
				sendErr = smtpDeliver(
					cfg,
					item.Email,
					item.Subject,
					string(data),
				)
			}
		}

		if sendErr == nil || item.Attempts >= 4 {
			if sendErr != nil {
				log.Print("mail job exhausted retries")
			}

			return tx.Exec(`
				UPDATE "MailJob"
				SET body = ''::bytea,
					"finishedAt" = (now() AT TIME ZONE 'UTC'),
					attempts = attempts + 1
				WHERE id = ?
			`, item.ID).Error
		}

		log.Print("mail delivery failed; retry scheduled")

		return tx.Exec(`
			UPDATE "MailJob"
			SET attempts = attempts + 1,
				"nextAttemptAt" = ?
			WHERE id = ?
		`,
			time.Now().UTC().Add(
				time.Duration(1<<item.Attempts)*time.Minute,
			),
			item.ID,
		).Error
	})

	return found, err
}

func (a *App) runMailWorker(
	ctx context.Context,
	cfg mailSettings,
) {
	ticker := time.NewTicker(15 * time.Second)

	defer ticker.Stop()

	for {
		if err := a.queueReminderEmails(ctx); err != nil &&
			ctx.Err() == nil {
			log.Print("email reminder queue failed")
		}

		for i := 0; i < 10 && ctx.Err() == nil; i++ {
			found, err := a.deliverMailJob(ctx, cfg)

			if err != nil {
				log.Print("mail worker failed")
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
