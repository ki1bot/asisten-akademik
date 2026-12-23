package main

import (
	"net/http"
	"net/url"
	"testing"
)

func TestDashboardGroupActivityIsolation(t *testing.T) {
	cfg := loadConfig()

	database, err := url.Parse(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}

	if cfg.AppEnv != "test" ||
		database.Path != "/kampushub_test" {
		t.Skip("dashboard integration requires kampushub_test")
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
		http.MethodGet,
		"/api/dashboard",
		"",
		nil,
		401,
	)

	response := workspaceTestRequest(
		t,
		handler,
		http.MethodPost,
		"/api/workspace/actions",
		owner.AccessToken,
		map[string]string{
			"action": "group.create",
			"title":  "Dashboard Integration Test",
		},
		200,
	)

	var created map[string]string
	workspaceDecode(t, response, &created)

	groupID := created["groupId"]

	if groupID == "" {
		t.Fatal("missing group id")
	}

	assertActivity := func(
		account workspaceTestAccount,
		expected bool,
	) {
		t.Helper()

		response := workspaceTestRequest(
			t,
			handler,
			http.MethodGet,
			"/api/dashboard",
			account.AccessToken,
			nil,
			200,
		)

		var summary struct {
			GroupActivity []struct {
				GroupID string `json:"groupId"`
			} `json:"groupActivity"`
		}

		workspaceDecode(t, response, &summary)

		if summary.GroupActivity == nil {
			t.Fatal("groupActivity must be an array")
		}

		found := false

		for _, item := range summary.GroupActivity {
			if item.GroupID == groupID {
				found = true
			}
		}

		if found != expected {
			t.Fatalf(
				"group activity visibility = %v, want %v",
				found,
				expected,
			)
		}
	}

	assertActivity(owner, true)
	assertActivity(member, false)

	var details struct {
		Groups []struct {
			ID         string `json:"id"`
			InviteCode string `json:"inviteCode"`
		} `json:"groups"`
	}

	workspaceDecode(
		t,
		workspaceTestRequest(
			t,
			handler,
			http.MethodGet,
			"/api/workspace",
			owner.AccessToken,
			nil,
			200,
		),
		&details,
	)

	inviteCode := ""

	for _, group := range details.Groups {
		if group.ID == groupID {
			inviteCode = group.InviteCode
		}
	}

	if inviteCode == "" {
		t.Fatal("missing invite code")
	}

	workspaceTestRequest(
		t,
		handler,
		http.MethodPost,
		"/api/workspace/actions",
		member.AccessToken,
		map[string]string{
			"action":     "group.join",
			"inviteCode": inviteCode,
		},
		200,
	)

	assertActivity(member, true)

	workspaceTestRequest(
		t,
		handler,
		http.MethodPost,
		"/api/workspace/actions",
		member.AccessToken,
		map[string]string{
			"action":  "group.leave",
			"groupId": groupID,
		},
		200,
	)

	assertActivity(member, false)
	assertActivity(owner, true)
}
