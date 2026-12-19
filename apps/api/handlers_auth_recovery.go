package main

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type forgotPasswordRequest struct {
	Email string `json:"email"`
}

type resetPasswordRequest struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

type verifyEmailRequest struct {
	Token string `json:"token"`
}

func (a *App) createRecovery(
	userID string,
	verify bool,
) (string, error) {
	cfg, err := configuredMail()

	if err != nil {
		return "", err
	}

	token, err := randomToken(32)

	if err != nil {
		return "", err
	}

	raw := ""

	err = a.DB.Transaction(func(tx *gorm.DB) error {
		var user User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where("id = ?", userID).First(&user).Error; err != nil {
			return err
		}

		if verify && user.EmailVerifiedAt != nil {
			return nil
		}

		now := time.Now().UTC()

		var model any = &PasswordResetToken{}

		if verify {
			model = &VerificationToken{}
		}

		var count int64

		if err := tx.Model(model).Where(
			`"userId" = ? AND "createdAt" > ?`,
			userID,
			now.Add(-time.Minute),
		).Count(&count).Error; err != nil {
			return err
		}

		if count > 0 {
			return nil
		}

		if err := tx.Model(model).Where(
			`"userId" = ? AND "usedAt" IS NULL`,
			userID,
		).Update("usedAt", now).Error; err != nil {
			return err
		}

		id := uuid.NewString()
		expires := now.Add(time.Hour)

		subject := "Reset password KampusHub"

		body := "Masukkan token berikut pada halaman reset password KampusHub. " +
			"Token berlaku selama satu jam. Abaikan email ini jika Anda tidak meminta reset password.\n\n" +
			token

		if verify {
			expires = now.Add(24 * time.Hour)
			subject = "Verifikasi email KampusHub"

			body = "Masukkan token berikut pada Pengaturan Akun KampusHub. " +
				"Token berlaku selama 24 jam.\n\n" + token

			err := tx.Create(&VerificationToken{
				ID:        id,
				UserID:    userID,
				TokenHash: hashToken(token),
				ExpiresAt: expires,
			}).Error

			if err != nil {
				return err
			}
		} else {
			err := tx.Create(&PasswordResetToken{
				ID:        id,
				UserID:    userID,
				TokenHash: hashToken(token),
				ExpiresAt: expires,
			}).Error

			if err != nil {
				return err
			}
		}

		if cfg.Address != "" {
			return a.enqueueMail(
				tx,
				userID,
				"recovery:"+id,
				subject,
				body,
				expires,
			)
		}

		if a.Config.AppEnv == "development" ||
			a.Config.AppEnv == "test" {
			raw = token
			return nil
		}

		return errors.New("SMTP not configured")
	})

	return raw, err
}

func (a *App) forgotPassword(c *gin.Context) {
	var req forgotPasswordRequest

	if c.ShouldBindJSON(&req) != nil {
		a.abort(c, 400, "Payload tidak valid")
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))

	if !validEmail(email) {
		a.abort(c, 400, "Format email tidak valid")
		return
	}

	response := gin.H{
		"message": "Jika email terdaftar, instruksi reset password akan dikirim",
	}

	var user User

	err := a.DB.Where("email = ?", email).First(&user).Error

	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(201, response)
		return
	}

	if err != nil {
		a.fail(c, err)
		return
	}

	raw, err := a.createRecovery(user.ID, false)

	if err != nil {
		a.fail(c, err)
		return
	}

	if raw != "" {
		response["resetToken"] = raw
	}

	c.JSON(201, response)
}

func (a *App) resendVerification(c *gin.Context) {
	raw, err := a.createRecovery(
		authUser(c).UserID,
		true,
	)

	if err != nil {
		a.fail(c, err)
		return
	}

	response := gin.H{
		"message": "Jika belum terverifikasi, token dikirim. Permintaan ulang dibatasi satu menit.",
	}

	if raw != "" {
		response["verificationToken"] = raw
	}

	c.JSON(202, response)
}

func (a *App) resetPassword(c *gin.Context) {
	var req resetPasswordRequest

	if c.ShouldBindJSON(&req) != nil ||
		len(req.Token) != 64 {
		a.abort(c, 400, "Token reset tidak valid")
		return
	}

	if message := validatePassword(req.Password); message != "" {
		a.abort(c, 400, message)
		return
	}

	var token PasswordResetToken

	err := a.DB.Where(
		`"tokenHash" = ?`,
		hashToken(req.Token),
	).First(&token).Error

	if err != nil ||
		token.UsedAt != nil ||
		!token.ExpiresAt.After(time.Now()) {
		a.abort(c, 400, "Token reset tidak valid atau kedaluwarsa")
		return
	}

	passwordHash, err := hashPassword(req.Password)

	if err != nil {
		a.fail(c, err)
		return
	}

	err = a.DB.Transaction(func(tx *gorm.DB) error {
		var user User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where("id = ?", token.UserID).First(&user).Error; err != nil {
			return err
		}

		now := time.Now().UTC()

		result := tx.Model(&PasswordResetToken{}).Where(
			`id = ? AND "usedAt" IS NULL AND "expiresAt" > ?`,
			token.ID,
			now,
		).Update("usedAt", now)

		if result.Error != nil {
			return result.Error
		}

		if result.RowsAffected != 1 {
			return gorm.ErrRecordNotFound
		}

		if err := tx.Model(&User{}).Where(
			"id = ?", user.ID,
		).Update("passwordHash", passwordHash).Error; err != nil {
			return err
		}

		if err := tx.Model(&PasswordResetToken{}).Where(
			`"userId" = ? AND "usedAt" IS NULL`,
			user.ID,
		).Update("usedAt", now).Error; err != nil {
			return err
		}

		return tx.Where(
			`"userId" = ?`, user.ID,
		).Delete(&Session{}).Error
	})

	if errors.Is(err, gorm.ErrRecordNotFound) {
		a.abort(c, 400, "Token reset tidak valid atau kedaluwarsa")
		return
	}

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message": "Password berhasil diperbarui. Silakan login kembali",
	})
}

func (a *App) verifyEmail(c *gin.Context) {
	var req verifyEmailRequest

	if c.ShouldBindJSON(&req) != nil ||
		len(req.Token) != 64 {
		a.abort(c, 400, "Token verifikasi tidak valid")
		return
	}

	var token VerificationToken

	err := a.DB.Where(
		`"tokenHash" = ?`,
		hashToken(req.Token),
	).First(&token).Error

	if err != nil ||
		token.UsedAt != nil ||
		!token.ExpiresAt.After(time.Now()) {
		a.abort(c, 400, "Token verifikasi tidak valid atau kedaluwarsa")
		return
	}

	err = a.DB.Transaction(func(tx *gorm.DB) error {
		var user User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where("id = ?", token.UserID).First(&user).Error; err != nil {
			return err
		}

		now := time.Now().UTC()

		result := tx.Model(&VerificationToken{}).Where(
			`id = ? AND "usedAt" IS NULL AND "expiresAt" > ?`,
			token.ID,
			now,
		).Update("usedAt", now)

		if result.Error != nil {
			return result.Error
		}

		if result.RowsAffected != 1 {
			return gorm.ErrRecordNotFound
		}

		if err := tx.Model(&User{}).Where(
			"id = ?", user.ID,
		).Update("emailVerifiedAt", now).Error; err != nil {
			return err
		}

		return tx.Model(&VerificationToken{}).Where(
			`"userId" = ? AND "usedAt" IS NULL`,
			user.ID,
		).Update("usedAt", now).Error
	})

	if errors.Is(err, gorm.ErrRecordNotFound) {
		a.abort(c, 400, "Token verifikasi tidak valid atau kedaluwarsa")
		return
	}

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(201, gin.H{
		"message": "Email berhasil diverifikasi",
	})
}

func validatePassword(password string) string {
	if len(password) < 8 {
		return "Password minimal 8 karakter"
	}

	if len(password) > 72 {
		return "Password maksimal 72 karakter"
	}

	var upper, lower, number bool

	for _, ch := range password {
		switch {
		case ch >= 'A' && ch <= 'Z':
			upper = true
		case ch >= 'a' && ch <= 'z':
			lower = true
		case ch >= '0' && ch <= '9':
			number = true
		}
	}

	if !upper {
		return "Password harus memiliki huruf besar"
	}

	if !lower {
		return "Password harus memiliki huruf kecil"
	}

	if !number {
		return "Password harus memiliki angka"
	}

	return ""
}
