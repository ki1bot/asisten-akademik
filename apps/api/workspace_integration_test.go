package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/google/uuid"
)

type workspaceTestAccount struct {
	User              User   `json:"user"`
	AccessToken       string `json:"accessToken"`
	VerificationToken string `json:"verificationToken"`
}

func workspaceTestRequest(
	t *testing.T,
	handler http.Handler,
	method string,
	path string,
	token string,
	payload any,
	expected int,
) *httptest.ResponseRecorder {
	t.Helper()

	var content []byte

	if payload != nil {
		var err error

		content, err = json.Marshal(payload)

		if err != nil {
			t.Fatal(err)
		}
	}

	request := httptest.NewRequest(
		method,
		path,
		bytes.NewReader(content),
	)

	request.Header.Set(
		"Content-Type",
		"application/json",
	)

	if token != "" {
		request.Header.Set(
			"Authorization",
			"Bearer "+token,
		)
	}

	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != expected {
		t.Fatalf(
			"%s %s: expected %d, got %d: %s",
			method,
			path,
			expected,
			response.Code,
			response.Body.String(),
		)
	}

	return response
}

func workspaceDecode(
	t *testing.T,
	response *httptest.ResponseRecorder,
	target any,
) {
	t.Helper()

	if err := json.Unmarshal(
		response.Body.Bytes(),
		target,
	); err != nil {
		t.Fatal(err)
	}
}

func workspaceRegister(
	t *testing.T,
	app *App,
	handler http.Handler,
) workspaceTestAccount {
	t.Helper()

	response := workspaceTestRequest(
		t,
		handler,
		http.MethodPost,
		"/api/auth/register",
		"",
		map[string]string{
			"name":       "Workspace Test",
			"email":      uuid.NewString() + "@example.test",
			"password":   "WorkspaceTest123",
			"deviceName": "Integration Test",
		},
		http.StatusCreated,
	)

	var account workspaceTestAccount

	workspaceDecode(t, response, &account)

	if account.AccessToken == "" ||
		account.VerificationToken == "" {
		t.Fatal("missing integration test tokens")
	}

	t.Cleanup(func() {
		if err := app.DB.Where(
			"id = ?",
			account.User.ID,
		).Delete(&User{}).Error; err != nil {
			t.Errorf("test account cleanup failed: %v", err)
		}
	})

	return account
}

func TestCampusWorkspaceIntegration(t *testing.T) {
	cfg := loadConfig()

	database, err := url.Parse(cfg.DatabaseURL)

	if err != nil {
		t.Fatal(err)
	}

	if cfg.AppEnv != "test" ||
		database.Path != "/kampushub_test" {
		t.Skip("workspace integration requires kampushub_test")
	}

	t.Setenv("SMTP_ADDR", "")
	t.Setenv("SMTP_FROM", "")
	t.Setenv("SMTP_USER", "")
	t.Setenv("SMTP_PASSWORD", "")

	app, err := newApp(cfg)

	if err != nil {
		t.Fatal(err)
	}

	sqlDB, err := app.DB.DB()

	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() {
		_ = sqlDB.Close()
	})

	handler := app.pushRouter()

	owner := workspaceRegister(t, app, handler)
	member := workspaceRegister(t, app, handler)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/auth/verify-email",
		"",
		map[string]string{
			"token": owner.VerificationToken,
		},
		201,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/auth/verify-email",
		"",
		map[string]string{
			"token": owner.VerificationToken,
		},
		400,
	)

	groupResponse := workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		owner.AccessToken,
		map[string]string{
			"action": "group.create",
			"title":  "Kelompok Integration Test",
		},
		200,
	)

	var group map[string]string

	workspaceDecode(t, groupResponse, &group)

	groupID := group["groupId"]

	if groupID == "" {
		t.Fatal("group id is missing")
	}

	workspaceTestRequest(
		t,
		handler,
		"GET",
		"/api/workspace?groupId="+groupID,
		member.AccessToken,
		nil,
		403,
	)

	response := workspaceTestRequest(
		t,
		handler,
		"GET",
		"/api/workspace?groupId="+groupID,
		owner.AccessToken,
		nil,
		200,
	)

	var workspace struct {
		Groups []struct {
			ID         string `json:"id"`
			InviteCode string `json:"inviteCode"`
		} `json:"groups"`
	}

	workspaceDecode(t, response, &workspace)

	inviteCode := ""

	for _, item := range workspace.Groups {
		if item.ID == groupID {
			inviteCode = item.InviteCode
		}
	}

	if inviteCode == "" {
		t.Fatal("invite code is missing")
	}

	var uploadBody bytes.Buffer

	writer := multipart.NewWriter(&uploadBody)

	if err := writer.WriteField("kind", "group"); err != nil {
		t.Fatal(err)
	}

	if err := writer.WriteField("groupId", groupID); err != nil {
		t.Fatal(err)
	}

	file, err := writer.CreateFormFile(
		"file",
		"material.txt",
	)

	if err != nil {
		t.Fatal(err)
	}

	if _, err := file.Write(
		[]byte("integration-test-material"),
	); err != nil {
		t.Fatal(err)
	}

	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}

	uploadRequest := httptest.NewRequest(
		"POST",
		"/api/workspace/files",
		&uploadBody,
	)

	uploadRequest.Header.Set(
		"Content-Type",
		writer.FormDataContentType(),
	)

	uploadRequest.Header.Set(
		"Authorization",
		"Bearer "+owner.AccessToken,
	)

	uploadResponse := httptest.NewRecorder()

	handler.ServeHTTP(uploadResponse, uploadRequest)

	if uploadResponse.Code != 201 {
		t.Fatalf(
			"upload failed: %s",
			uploadResponse.Body.String(),
		)
	}

	var uploaded map[string]string

	workspaceDecode(t, uploadResponse, &uploaded)

	fileID := uploaded["id"]

	workspaceTestRequest(
		t,
		handler,
		"GET",
		"/api/workspace/files/"+fileID,
		member.AccessToken,
		nil,
		404,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		member.AccessToken,
		map[string]string{
			"action":     "group.join",
			"inviteCode": inviteCode,
		},
		200,
	)

	download := workspaceTestRequest(
		t,
		handler,
		"GET",
		"/api/workspace/files/"+fileID,
		member.AccessToken,
		nil,
		200,
	)

	if download.Body.String() != "integration-test-material" {
		t.Fatal("downloaded file content does not match")
	}

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		member.AccessToken,
		map[string]string{
			"action":  "group.delete",
			"groupId": groupID,
		},
		403,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		member.AccessToken,
		map[string]string{
			"action":  "note.create",
			"groupId": groupID,
			"title":   "Catatan bersama",
			"body":    "Integration test",
		},
		200,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		owner.AccessToken,
		map[string]string{
			"action": "folder.create",
			"title":  "Folder sebelum backup",
		},
		200,
	)

	snapshot := workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/backups",
		owner.AccessToken,
		nil,
		201,
	)

	var backup map[string]string

	workspaceDecode(t, snapshot, &backup)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/backups/"+backup["id"]+"/restore",
		member.AccessToken,
		map[string]bool{"confirm": true},
		404,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		owner.AccessToken,
		map[string]string{
			"action": "folder.create",
			"title":  "Folder setelah backup",
		},
		200,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/backups/"+backup["id"]+"/restore",
		owner.AccessToken,
		map[string]bool{"confirm": true},
		200,
	)

	var count int64

	err = app.DB.Raw(`
		SELECT count(*) FROM "Folder"
		WHERE "userId" = ?
		AND name = 'Folder setelah backup'
	`, owner.User.ID).Row().Scan(&count)

	if err != nil {
		t.Fatal(err)
	}

	if count != 0 {
		t.Fatal("restore did not replace folder state")
	}

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/workspace/actions",
		owner.AccessToken,
		map[string]string{
			"action":     "group.remove",
			"groupId":    groupID,
			"assigneeId": member.User.ID,
		},
		200,
	)

	workspaceTestRequest(
		t,
		handler,
		"GET",
		"/api/workspace/files/"+fileID,
		member.AccessToken,
		nil,
		404,
	)

	recovery := workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/auth/forgot-password",
		"",
		map[string]string{
			"email": owner.User.Email,
		},
		201,
	)

	var recoveryData map[string]string

	workspaceDecode(t, recovery, &recoveryData)

	resetToken := recoveryData["resetToken"]

	if resetToken == "" {
		t.Fatal("reset token is missing")
	}

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/auth/reset-password",
		"",
		map[string]string{
			"token":    resetToken,
			"password": "NewPassword123",
		},
		201,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/auth/reset-password",
		"",
		map[string]string{
			"token":    resetToken,
			"password": "AnotherPassword123",
		},
		400,
	)

	workspaceTestRequest(
		t,
		handler,
		"GET",
		"/api/auth/me",
		owner.AccessToken,
		nil,
		401,
	)

	workspaceTestRequest(
		t,
		handler,
		"POST",
		"/api/auth/login",
		"",
		map[string]string{
			"email":      owner.User.Email,
			"password":   "NewPassword123",
			"deviceName": "Integration Test",
		},
		201,
	)
}
