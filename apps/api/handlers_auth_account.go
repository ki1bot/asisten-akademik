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

type registerRequest struct {
	Name       string `json:"name"`
	Email      string `json:"email"`
	Password   string `json:"password"`
	DeviceName string `json:"deviceName"`
}

type loginRequest struct {
	Email      string `json:"email"`
	Password   string `json:"password"`
	DeviceName string `json:"deviceName"`
}

func (a *App) register(c *gin.Context) {
	var req registerRequest

	if c.ShouldBindJSON(&req) != nil {
		a.abort(c, 400, "Payload tidak valid")
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.DeviceName = strings.TrimSpace(req.DeviceName)

	if len(req.Name) < 2 || len(req.Name) > 100 {
		a.abort(c, 400, "Nama harus memiliki 2 sampai 100 karakter")
		return
	}

	if !validEmail(req.Email) {
		a.abort(c, 400, "Format email tidak valid")
		return
	}

	if len(req.DeviceName) > 100 {
		a.abort(c, 400, "Nama perangkat maksimal 100 karakter")
		return
	}

	if message := validatePassword(req.Password); message != "" {
		a.abort(c, 400, message)
		return
	}

	var count int64

	if err := a.DB.Model(&User{}).Where(
		"email = ?", req.Email,
	).Count(&count).Error; err != nil {
		a.fail(c, err)
		return
	}

	if count > 0 {
		a.abort(c, 409, "Email sudah terdaftar")
		return
	}

	passwordHash, err := hashPassword(req.Password)

	if err != nil {
		a.fail(c, err)
		return
	}

	user := User{
		ID:           uuid.NewString(),
		Email:        req.Email,
		PasswordHash: passwordHash,
		Role:         "STUDENT",
	}

	profile := Profile{
		ID:       uuid.NewString(),
		UserID:   user.ID,
		Name:     req.Name,
		Timezone: "Asia/Jakarta",
	}

	mailCfg, err := configuredMail()

	if err != nil ||
		(mailCfg.Address == "" && a.Config.AppEnv == "production") {
		a.abort(c, 503, "Layanan email belum dikonfigurasi")
		return
	}

	verificationToken, err := randomToken(32)

	if err != nil {
		a.fail(c, err)
		return
	}

	verification := VerificationToken{
		ID:        uuid.NewString(),
		UserID:    user.ID,
		TokenHash: hashToken(verificationToken),
		ExpiresAt: time.Now().UTC().Add(24 * time.Hour),
	}

	var accessToken string
	var refreshToken string

	err = a.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&user).Error; err != nil {
			return err
		}

		if err := tx.Create(&profile).Error; err != nil {
			return err
		}

		welcome := Notification{
			ID:     uuid.NewString(),
			UserID: user.ID,
			Type:   "SYSTEM",
			Title:  "Selamat datang di KampusHub",
			Message: "Akun Anda siap digunakan untuk mengatur " +
				"aktivitas akademik.",
		}

		if err := tx.Create(&welcome).Error; err != nil {
			return err
		}

		if err := tx.Create(&verification).Error; err != nil {
			return err
		}

		if mailCfg.Address != "" {
			err := a.enqueueMail(
				tx,
				user.ID,
				"verification:"+verification.ID,
				"Verifikasi email KampusHub",
				"Masukkan token berikut pada Pengaturan Akun KampusHub. "+
					"Berlaku selama 24 jam.\n\n"+verificationToken,
				verification.ExpiresAt,
			)

			if err != nil {
				return err
			}
		}

		var err error

		accessToken, refreshToken, err =
			a.createSessionAndTokens(
				tx,
				user,
				req.DeviceName,
				c.ClientIP(),
				c.GetHeader("User-Agent"),
			)

		return err
	})

	if err != nil {
		a.fail(c, err)
		return
	}

	user.Profile = &profile

	response := gin.H{
		"user":         user,
		"accessToken":  accessToken,
		"refreshToken": refreshToken,
	}

	if mailCfg.Address == "" &&
		(a.Config.AppEnv == "development" || a.Config.AppEnv == "test") {
		response["verificationToken"] = verificationToken
	}

	c.JSON(http.StatusCreated, response)
}

func (a *App) login(c *gin.Context) {
	var req loginRequest

	if c.ShouldBindJSON(&req) != nil {
		a.abort(c, 400, "Payload tidak valid")
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.DeviceName = strings.TrimSpace(req.DeviceName)

	if !validEmail(req.Email) ||
		len(req.Password) < 8 ||
		len(req.Password) > 72 {
		a.abort(c, 401, "Email atau password salah")
		return
	}

	if len(req.DeviceName) > 100 {
		a.abort(c, 400, "Nama perangkat maksimal 100 karakter")
		return
	}

	var user User

	err := a.DB.Preload("Profile").Where(
		"email = ?", req.Email,
	).First(&user).Error

	if errors.Is(err, gorm.ErrRecordNotFound) {
		a.abort(c, 401, "Email atau password salah")
		return
	}

	if err != nil {
		a.fail(c, err)
		return
	}

	if !verifyPassword(user.PasswordHash, req.Password) {
		a.abort(c, 401, "Email atau password salah")
		return
	}

	invalidLogin := errors.New("invalid login")
	var accessToken, refreshToken string

	err = a.DB.Transaction(func(tx *gorm.DB) error {
		var current User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where("id = ?", user.ID).First(&current).Error; err != nil {
			return err
		}

		if current.PasswordHash != user.PasswordHash {
			return invalidLogin
		}

		var err error

		accessToken, refreshToken, err =
			a.createSessionAndTokens(
				tx,
				current,
				req.DeviceName,
				c.ClientIP(),
				c.GetHeader("User-Agent"),
			)

		return err
	})

	if errors.Is(err, invalidLogin) {
		a.abort(c, 401, "Email atau password salah")
		return
	}

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"user":         user,
		"accessToken":  accessToken,
		"refreshToken": refreshToken,
	})
}
