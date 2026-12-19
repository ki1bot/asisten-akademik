package main

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"gorm.io/gorm/logger"
)

var workspaceForbidden = errors.New("Akses tidak diizinkan")
var workspaceInvalid = errors.New("Data tidak valid")

func (a *App) completeRouter() *gin.Engine {
	router := a.extendedRouter()
	secured := router.Group("/api", a.authMiddleware())

	secured.PATCH("/account/profile", a.updateProfile)
	secured.POST("/account/verification", a.resendVerification)
	secured.GET("/account/preferences", a.preferences)
	secured.PATCH("/account/preferences", a.updatePreferences)

	secured.GET("/workspace", a.workspace)
	secured.GET("/workspace/search", a.workspaceSearch)
	secured.POST("/workspace/actions", a.workspaceAction)
	secured.POST("/workspace/files", a.uploadWorkspaceFile)
	secured.GET("/workspace/files/:id", a.downloadWorkspaceFile)

	secured.GET("/workspace/backups", a.listBackups)
	secured.POST("/workspace/backups", a.createBackup)
	secured.POST("/workspace/backups/:id/restore", a.restoreBackup)
	secured.DELETE("/workspace/backups/:id", a.deleteBackup)
	secured.PATCH("/workspace/sync-assignment", a.syncAssignment)

	return router
}

func (a *App) updateProfile(c *gin.Context) {
	var req struct {
		Name       string `json:"name"`
		StudentID  string `json:"studentId"`
		University string `json:"university"`
		Faculty    string `json:"faculty"`
		Major      string `json:"major"`
		Timezone   string `json:"timezone"`
	}

	if c.ShouldBindJSON(&req) != nil {
		a.abort(c, 400, "Data profil tidak valid")
		return
	}

	req.Name = strings.TrimSpace(req.Name)

	if len(req.Name) < 2 || len(req.Name) > 100 ||
		len(req.StudentID) > 50 ||
		len(req.University) > 160 ||
		len(req.Faculty) > 160 ||
		len(req.Major) > 160 {
		a.abort(c, 400, "Panjang data profil tidak valid")
		return
	}

	if req.Timezone == "" || req.Timezone == "Local" {
		a.abort(c, 400, "Zona waktu tidak valid")
		return
	}

	if _, err := time.LoadLocation(req.Timezone); err != nil {
		a.abort(c, 400, "Zona waktu tidak valid")
		return
	}

	result := a.DB.Model(&Profile{}).
		Where(`"userId" = ?`, authUser(c).UserID).
		Updates(map[string]any{
			"name":       req.Name,
			"studentId":  trimNullable(&req.StudentID),
			"university": trimNullable(&req.University),
			"faculty":    trimNullable(&req.Faculty),
			"major":      trimNullable(&req.Major),
			"timezone":   req.Timezone,
		})

	if result.Error != nil {
		a.fail(c, result.Error)
		return
	}

	if result.RowsAffected == 0 {
		a.abort(c, 404, "Profil tidak ditemukan")
		return
	}

	a.me(c)
}

type accountPreferences struct {
	EmailReminder bool   `json:"emailReminder"`
	Theme         string `json:"theme"`
}

func (a *App) preferences(c *gin.Context) {
	p := accountPreferences{Theme: "light"}

	err := a.DB.Raw(`
		SELECT "emailReminder" AS email_reminder, theme
		FROM "AccountPreference"
		WHERE "userId" = ?
	`, authUser(c).UserID).Scan(&p).Error

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(200, p)
}

func (a *App) updatePreferences(c *gin.Context) {
	var p accountPreferences

	if c.ShouldBindJSON(&p) != nil ||
		!contains([]string{"light", "dark"}, p.Theme) {
		a.abort(c, 400, "Pengaturan tidak valid")
		return
	}

	uid := authUser(c).UserID

	if p.EmailReminder {
		var user User

		if err := a.DB.Where(
			"id = ?", uid,
		).First(&user).Error; err != nil {
			a.fail(c, err)
			return
		}

		cfg, err := configuredMail()

		if user.EmailVerifiedAt == nil ||
			err != nil || cfg.Address == "" {
			a.abort(c, 400, "Verifikasi email dan konfigurasi SMTP diperlukan")
			return
		}
	}

	err := a.DB.Exec(`
		INSERT INTO "AccountPreference" (
			"userId", "emailReminder", theme
		)
		VALUES (?, ?, ?)
		ON CONFLICT ("userId") DO UPDATE
		SET "emailReminder" = EXCLUDED."emailReminder",
			theme = EXCLUDED.theme
	`, uid, p.EmailReminder, p.Theme).Error

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(200, p)
}

func workspaceRows(
	db *gorm.DB,
	query string,
	args ...any,
) (json.RawMessage, error) {
	var raw string

	err := db.Raw(
		`SELECT COALESCE(jsonb_agg(to_jsonb(q)), '[]'::jsonb)::text
		FROM (`+query+`) q`,
		args...,
	).Row().Scan(&raw)

	return json.RawMessage(raw), err
}

func (a *App) workspace(c *gin.Context) {
	uid := authUser(c).UserID
	db := a.DB.WithContext(c.Request.Context())

	data := gin.H{}

	queries := []struct {
		key string
		sql string
	}{
		{
			"folders",
			`SELECT id, name FROM "Folder"
			WHERE "userId" = ? ORDER BY name`,
		},
		{
			"courses",
			`SELECT id, name FROM "Course"
			WHERE "userId" = ? ORDER BY name`,
		},
		{
			"assignments",
			`SELECT id, title, status,
				"updatedAt" AT TIME ZONE 'UTC' AS "updatedAt"
			FROM "Assignment"
			WHERE "userId" = ? ORDER BY deadline`,
		},
		{
			"materials",
			`SELECT f.id, f.name, m.title, m."courseId",
				m."folderId", octet_length(f.content) AS size
			FROM "Material" m JOIN "File" f ON f.id = m.id
			WHERE f."userId" = ? ORDER BY f."createdAt" DESC`,
		},
		{
			"attachments",
			`SELECT f.id, f.name, x."assignmentId"
			FROM "AssignmentAttachment" x
			JOIN "File" f ON f.id = x.id
			WHERE f."userId" = ?`,
		},
		{
			"notes",
			`SELECT id, title, body, "courseId", "updatedAt"
			FROM "Note"
			WHERE "userId" = ? AND "groupId" IS NULL
			ORDER BY "updatedAt" DESC`,
		},
		{
			"groups",
			`SELECT g.id, g.name, m.role,
				CASE WHEN m.role = 'OWNER'
					THEN g."inviteCode"
					ELSE NULL END AS "inviteCode"
			FROM "Group" g
			JOIN "GroupMember" m ON m."groupId" = g.id
			WHERE m."userId" = ? ORDER BY g.name`,
		},
	}

	for _, query := range queries {
		raw, err := workspaceRows(db, query.sql, uid)

		if err != nil {
			a.fail(c, err)
			return
		}

		data[query.key] = raw
	}

	group := c.Query("groupId")

	if group != "" {
		if !validUUID(group) {
			a.abort(c, 400, "Kelompok tidak valid")
			return
		}

		err := db.Transaction(func(tx *gorm.DB) error {
			if err := lockGroup(tx, group, uid, false); err != nil {
				return err
			}

			details := []struct {
				key string
				sql string
			}{
				{
					"members",
					`SELECT m."userId", m.role, p.name
					FROM "GroupMember" m
					JOIN "Profile" p ON p."userId" = m."userId"
					WHERE m."groupId" = ? ORDER BY m.role, p.name`,
				},
				{
					"tasks",
					`SELECT id, title, "assigneeId", status, deadline
					FROM "GroupTask" WHERE "groupId" = ?
					ORDER BY deadline NULLS LAST`,
				},
				{
					"sharedNotes",
					`SELECT id, title, body, "userId", "updatedAt"
					FROM "Note" WHERE "groupId" = ?
					ORDER BY "updatedAt" DESC`,
				},
				{
					"comments",
					`SELECT x.id, x.body, p.name, x."createdAt"
					FROM "GroupComment" x
					JOIN "Profile" p ON p."userId" = x."userId"
					WHERE x."groupId" = ?
					ORDER BY x."createdAt" DESC LIMIT 100`,
				},
				{
					"activity",
					`SELECT l.id, l.action,
						COALESCE(p.name, 'Pengguna') AS name,
						l."createdAt"
					FROM "ActivityLog" l
					LEFT JOIN "Profile" p ON p."userId" = l."userId"
					WHERE l."groupId" = ?
					ORDER BY l."createdAt" DESC LIMIT 100`,
				},
				{
					"groupFiles",
					`SELECT id, name, "userId" FROM "File"
					WHERE "groupId" = ? ORDER BY "createdAt" DESC`,
				},
			}

			for _, query := range details {
				raw, err := workspaceRows(tx, query.sql, group)

				if err != nil {
					return err
				}

				data[query.key] = raw
			}

			return nil
		})

		if err != nil {
			a.workspaceError(c, err)
			return
		}
	}

	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, data)
}

func (a *App) workspaceSearch(c *gin.Context) {
	term := strings.TrimSpace(c.Query("q"))

	if len(term) < 2 || len(term) > 100 {
		a.abort(c, 400, "Pencarian membutuhkan 2–100 karakter")
		return
	}

	uid := authUser(c).UserID

	q := "%" + strings.NewReplacer(
		"\\", "\\\\", "%", "\\%", "_", "\\_",
	).Replace(term) + "%"

	raw, err := workspaceRows(a.DB, `
		SELECT id, title, kind FROM (
			SELECT id, name AS title, 'COURSE' AS kind
			FROM "Course" WHERE "userId" = ?

			UNION ALL
			SELECT id, title, 'ASSIGNMENT'
			FROM "Assignment" WHERE "userId" = ?

			UNION ALL
			SELECT id, title, 'EXAM'
			FROM "Exam" WHERE "userId" = ?

			UNION ALL
			SELECT id, title, 'NOTE'
			FROM "Note" WHERE "userId" = ? AND "groupId" IS NULL

			UNION ALL
			SELECT m.id, m.title, 'MATERIAL'
			FROM "Material" m JOIN "File" f ON f.id = m.id
			WHERE f."userId" = ?

			UNION ALL
			SELECT g.id, g.name, 'GROUP'
			FROM "Group" g JOIN "GroupMember" m ON m."groupId" = g.id
			WHERE m."userId" = ?

			UNION ALL
			SELECT n.id, n.title, 'SHARED_NOTE'
			FROM "Note" n JOIN "GroupMember" m
				ON m."groupId" = n."groupId"
			WHERE m."userId" = ?
		) x
		WHERE title ILIKE ?
		ORDER BY title LIMIT 100
	`, uid, uid, uid, uid, uid, uid, uid, q)

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(200, raw)
}

func requireGroup(
	db *gorm.DB,
	group, uid string,
	owner bool,
) error {
	var member struct {
		Role string
	}

	r := db.Raw(`
		SELECT role FROM "GroupMember"
		WHERE "groupId" = ? AND "userId" = ?
	`, group, uid).Scan(&member)

	if r.Error != nil {
		return r.Error
	}

	if r.RowsAffected != 1 ||
		(owner && member.Role != "OWNER") {
		return workspaceForbidden
	}

	return nil
}

func lockGroup(
	db *gorm.DB,
	group, uid string,
	owner bool,
) error {
	var row struct {
		ID string
	}

	result := db.Raw(`
		SELECT id FROM "Group" WHERE id = ? FOR UPDATE
	`, group).Scan(&row)

	if result.Error != nil {
		return result.Error
	}

	if result.RowsAffected != 1 {
		return workspaceForbidden
	}

	return requireGroup(db, group, uid, owner)
}

func groupLog(
	db *gorm.DB,
	group, uid, action string,
) error {
	return db.Exec(`
		INSERT INTO "ActivityLog" (
			id, "groupId", "userId", action
		)
		VALUES (?, ?, ?, ?)
	`, uuid.NewString(), group, uid, action).Error
}

func checkedExec(
	db *gorm.DB,
	query string,
	args ...any,
) error {
	result := db.Exec(query, args...)

	if result.Error != nil {
		return result.Error
	}

	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}

	return nil
}

func (a *App) workspaceError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, workspaceForbidden):
		a.abort(c, 403, "Akses tidak diizinkan")

	case errors.Is(err, workspaceInvalid):
		a.abort(c, 400, "Data tidak valid")

	case errors.Is(err, gorm.ErrRecordNotFound):
		a.abort(c, 404, "Data tidak ditemukan")

	default:
		a.fail(c, err)
	}
}

type workspaceRequest struct {
	Action     string `json:"action"`
	ID         string `json:"id"`
	GroupID    string `json:"groupId"`
	CourseID   string `json:"courseId"`
	AssigneeID string `json:"assigneeId"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	Status     string `json:"status"`
	InviteCode string `json:"inviteCode"`
	Deadline   string `json:"deadline"`
}

func (a *App) workspaceAction(c *gin.Context) {
	var req workspaceRequest

	c.Request.Body = http.MaxBytesReader(
		c.Writer, c.Request.Body, 64*1024,
	)

	if c.ShouldBindJSON(&req) != nil {
		a.abort(c, 400, "Payload tidak valid")
		return
	}

	req.Title = strings.TrimSpace(req.Title)
	req.Body = strings.TrimSpace(req.Body)

	for _, id := range []string{
		req.ID, req.GroupID, req.CourseID, req.AssigneeID,
	} {
		if id != "" && !validUUID(id) {
			a.abort(c, 400, "ID tidak valid")
			return
		}
	}

	if len(req.Title) > 160 ||
		len(req.Body) > 20000 ||
		len(req.InviteCode) > 64 {
		a.abort(c, 400, "Data terlalu panjang")
		return
	}

	uid := authUser(c).UserID

	output := gin.H{
		"message": "Data berhasil disimpan",
	}

	err := a.DB.WithContext(
		c.Request.Context(),
	).Transaction(func(tx *gorm.DB) error {
		switch req.Action {
		case "folder.create":
			if len(req.Title) < 1 || len(req.Title) > 100 {
				return workspaceInvalid
			}

			return tx.Exec(`
				INSERT INTO "Folder" (id, "userId", name)
				VALUES (?, ?, ?)
			`, uuid.NewString(), uid, req.Title).Error

		case "folder.delete":
			return checkedExec(tx, `
				DELETE FROM "Folder"
				WHERE id = ? AND "userId" = ?
			`, req.ID, uid)

		case "folder.rename":
			if len(req.Title) < 1 || len(req.Title) > 100 {
				return workspaceInvalid
			}

			return checkedExec(tx, `
				UPDATE "Folder" SET name = ?
				WHERE id = ? AND "userId" = ?
			`, req.Title, req.ID, uid)

		case "note.create":
			if req.Title == "" || req.Body == "" ||
				(req.GroupID == "") == (req.CourseID == "") {
				return workspaceInvalid
			}

			if req.GroupID != "" {
				if err := lockGroup(
					tx, req.GroupID, uid, false,
				); err != nil {
					return err
				}

				err := tx.Exec(`
					INSERT INTO "Note" (
						id, "userId", "groupId", title, body
					)
					VALUES (?, ?, ?, ?, ?)
				`, uuid.NewString(), uid, req.GroupID, req.Title, req.Body).Error

				if err != nil {
					return err
				}

				return groupLog(
					tx, req.GroupID, uid, "Menambahkan catatan bersama",
				)
			}

			return checkedExec(tx, `
				INSERT INTO "Note" (
					id, "userId", "courseId", title, body
				)
				SELECT ?, "userId", id, ?, ?
				FROM "Course" WHERE id = ? AND "userId" = ?
			`, uuid.NewString(), req.Title, req.Body, req.CourseID, uid)

		case "note.update", "note.delete":
			if req.Action == "note.update" &&
				(req.Title == "" || req.Body == "") {
				return workspaceInvalid
			}

			if req.GroupID != "" {
				if err := lockGroup(
					tx, req.GroupID, uid, false,
				); err != nil {
					return err
				}

				condition := `
					WHERE id = ? AND "groupId" = ?
					AND (
						"userId" = ?
						OR EXISTS (
							SELECT 1 FROM "Group"
							WHERE id = ? AND "ownerId" = ?
						)
					)
				`

				var err error

				if req.Action == "note.update" {
					err = checkedExec(tx, `
						UPDATE "Note"
						SET title = ?, body = ?,
							"updatedAt" = (now() AT TIME ZONE 'UTC')
					`+condition,
						req.Title, req.Body, req.ID,
						req.GroupID, uid, req.GroupID, uid,
					)
				} else {
					err = checkedExec(
						tx, `DELETE FROM "Note" `+condition,
						req.ID, req.GroupID, uid, req.GroupID, uid,
					)
				}

				if err != nil {
					return err
				}

				return groupLog(
					tx, req.GroupID, uid, "Mengubah catatan bersama",
				)
			}

			if req.Action == "note.update" {
				return checkedExec(tx, `
					UPDATE "Note"
					SET title = ?, body = ?,
						"updatedAt" = (now() AT TIME ZONE 'UTC')
					WHERE id = ? AND "userId" = ?
						AND "groupId" IS NULL
				`, req.Title, req.Body, req.ID, uid)
			}

			return checkedExec(tx, `
				DELETE FROM "Note"
				WHERE id = ? AND "userId" = ?
					AND "groupId" IS NULL
			`, req.ID, uid)

		case "file.delete":
			if req.GroupID == "" {
				return checkedExec(tx, `
					DELETE FROM "File"
					WHERE id = ? AND "userId" = ?
						AND "groupId" IS NULL
				`, req.ID, uid)
			}

			if err := lockGroup(
				tx, req.GroupID, uid, false,
			); err != nil {
				return err
			}

			err := checkedExec(tx, `
				DELETE FROM "File"
				WHERE id = ? AND "groupId" = ?
				AND (
					"userId" = ?
					OR EXISTS (
						SELECT 1 FROM "Group"
						WHERE id = ? AND "ownerId" = ?
					)
				)
			`, req.ID, req.GroupID, uid, req.GroupID, uid)

			if err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Menghapus lampiran",
			)

		case "group.create":
			if req.Title == "" || len(req.Title) > 100 {
				return workspaceInvalid
			}

			group := uuid.NewString()
			code, err := randomToken(16)

			if err != nil {
				return err
			}

			if err := tx.Exec(`
				INSERT INTO "Group" (
					id, "ownerId", name, "inviteCode"
				)
				VALUES (?, ?, ?, ?)
			`, group, uid, req.Title, code).Error; err != nil {
				return err
			}

			if err := tx.Exec(`
				INSERT INTO "GroupMember" (
					"groupId", "userId", role
				)
				VALUES (?, ?, 'OWNER')
			`, group, uid).Error; err != nil {
				return err
			}

			output["groupId"] = group

			return groupLog(tx, group, uid, "Membuat kelompok")

		case "group.join":
			var group struct {
				ID string
			}

			r := tx.Raw(`
				SELECT id FROM "Group"
				WHERE "inviteCode" = ? FOR UPDATE
			`, req.InviteCode).Scan(&group)

			if r.Error != nil {
				return r.Error
			}

			if r.RowsAffected != 1 {
				return workspaceInvalid
			}

			r = tx.Exec(`
				INSERT INTO "GroupMember" (
					"groupId", "userId", role
				)
				VALUES (?, ?, 'MEMBER')
				ON CONFLICT DO NOTHING
			`, group.ID, uid)

			if r.Error != nil {
				return r.Error
			}

			output["groupId"] = group.ID

			if r.RowsAffected == 0 {
				return nil
			}

			return groupLog(
				tx, group.ID, uid, "Bergabung dengan kelompok",
			)

		case "group.delete":
			if err := lockGroup(
				tx, req.GroupID, uid, true,
			); err != nil {
				return err
			}

			return checkedExec(tx, `
				DELETE FROM "Group"
				WHERE id = ? AND "ownerId" = ?
			`, req.GroupID, uid)

		case "group.rotate":
			if err := lockGroup(
				tx, req.GroupID, uid, true,
			); err != nil {
				return err
			}

			code, err := randomToken(16)

			if err != nil {
				return err
			}

			return checkedExec(tx, `
				UPDATE "Group" SET "inviteCode" = ?
				WHERE id = ?
			`, code, req.GroupID)

		case "group.remove":
			if err := lockGroup(
				tx, req.GroupID, uid, true,
			); err != nil {
				return err
			}

			if req.AssigneeID == uid {
				return workspaceInvalid
			}

			if err := checkedExec(tx, `
				DELETE FROM "GroupMember"
				WHERE "groupId" = ? AND "userId" = ?
				AND role = 'MEMBER'
			`, req.GroupID, req.AssigneeID); err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Menghapus anggota",
			)

		case "group.leave":
			if err := lockGroup(
				tx, req.GroupID, uid, false,
			); err != nil {
				return err
			}

			if err := checkedExec(tx, `
				DELETE FROM "GroupMember"
				WHERE "groupId" = ? AND "userId" = ?
				AND role = 'MEMBER'
			`, req.GroupID, uid); err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Keluar dari kelompok",
			)

		case "task.create":
			if err := lockGroup(
				tx, req.GroupID, uid, true,
			); err != nil {
				return err
			}

			if req.Title == "" || req.AssigneeID == "" {
				return workspaceInvalid
			}

			if err := requireGroup(
				tx, req.GroupID, req.AssigneeID, false,
			); err != nil {
				return err
			}

			var deadline *time.Time

			if req.Deadline != "" {
				d, err := parseISOTime(req.Deadline)

				if err != nil {
					return workspaceInvalid
				}

				deadline = &d
			}

			if err := tx.Exec(`
				INSERT INTO "GroupTask" (
					id, "groupId", "assigneeId", title, deadline
				)
				VALUES (?, ?, ?, ?, ?)
			`, uuid.NewString(), req.GroupID,
				req.AssigneeID, req.Title, deadline,
			).Error; err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Membagikan tugas kelompok",
			)

		case "task.assign":
			if err := lockGroup(
				tx, req.GroupID, uid, true,
			); err != nil {
				return err
			}

			if err := requireGroup(
				tx, req.GroupID, req.AssigneeID, false,
			); err != nil {
				return err
			}

			if err := checkedExec(tx, `
				UPDATE "GroupTask" SET "assigneeId" = ?
				WHERE id = ? AND "groupId" = ?
			`, req.AssigneeID, req.ID, req.GroupID); err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Mengubah penanggung jawab tugas",
			)

		case "task.status":
			if err := lockGroup(
				tx, req.GroupID, uid, false,
			); err != nil {
				return err
			}

			if !contains(
				[]string{"TODO", "IN_PROGRESS", "COMPLETED"},
				req.Status,
			) {
				return workspaceInvalid
			}

			err := checkedExec(tx, `
				UPDATE "GroupTask" SET status = ?
				WHERE id = ? AND "groupId" = ?
				AND (
					"assigneeId" = ?
					OR EXISTS (
						SELECT 1 FROM "Group"
						WHERE id = ? AND "ownerId" = ?
					)
				)
			`, req.Status, req.ID, req.GroupID, uid, req.GroupID, uid)

			if err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Memperbarui status tugas",
			)

		case "task.delete":
			if err := lockGroup(
				tx, req.GroupID, uid, true,
			); err != nil {
				return err
			}

			if err := checkedExec(tx, `
				DELETE FROM "GroupTask"
				WHERE id = ? AND "groupId" = ?
			`, req.ID, req.GroupID); err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Menghapus tugas",
			)

		case "comment.create":
			if err := lockGroup(
				tx, req.GroupID, uid, false,
			); err != nil {
				return err
			}

			if req.Body == "" || len(req.Body) > 4000 {
				return workspaceInvalid
			}

			if err := tx.Exec(`
				INSERT INTO "GroupComment" (
					id, "groupId", "userId", body
				)
				VALUES (?, ?, ?, ?)
			`, uuid.NewString(), req.GroupID, uid, req.Body).Error; err != nil {
				return err
			}

			return groupLog(
				tx, req.GroupID, uid, "Menambahkan komentar",
			)

		default:
			return workspaceInvalid
		}
	})

	if err != nil {
		a.workspaceError(c, err)
		return
	}

	c.JSON(200, output)
}

func (a *App) uploadWorkspaceFile(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(
		c.Writer, c.Request.Body, 11*1024*1024,
	)

	if err := c.Request.ParseMultipartForm(
		11 * 1024 * 1024,
	); err != nil {
		a.abort(c, 400, "File maksimal 10 MB")
		return
	}

	defer c.Request.MultipartForm.RemoveAll()

	file, header, err := c.Request.FormFile("file")

	if err != nil {
		a.abort(c, 400, "File wajib diisi")
		return
	}

	defer file.Close()

	name := filepath.Base(
		strings.ReplaceAll(header.Filename, "\\", "/"),
	)

	if name == "" || len(name) > 200 ||
		strings.ContainsAny(name, "\r\n\x00") {
		a.abort(c, 400, "Nama file tidak valid")
		return
	}

	content, err := io.ReadAll(
		io.LimitReader(file, 10*1024*1024+1),
	)

	if err != nil || len(content) == 0 ||
		len(content) > 10*1024*1024 {
		a.abort(c, 400, "File kosong atau melebihi 10 MB")
		return
	}

	kind := c.PostForm("kind")
	course := c.PostForm("courseId")
	folder := c.PostForm("folderId")
	group := c.PostForm("groupId")
	assignment := c.PostForm("assignmentId")
	title := strings.TrimSpace(c.PostForm("title"))

	if title == "" {
		title = name
	}

	if len(title) > 160 {
		a.abort(c, 400, "Judul maksimal 160 karakter")
		return
	}

	uid := authUser(c).UserID
	id := uuid.NewString()

	err = a.DB.Session(
		&gorm.Session{Logger: logger.Discard},
	).Transaction(func(tx *gorm.DB) error {
		var owner User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Select("id").Where(
			"id = ?", uid,
		).First(&owner).Error; err != nil {
			return err
		}

		if err := tx.Exec(`
			DELETE FROM "File" f
			WHERE f."userId" = ?
			AND f."groupId" IS NULL
			AND NOT EXISTS (
				SELECT 1 FROM "Material" m WHERE m.id = f.id
			)
			AND NOT EXISTS (
				SELECT 1 FROM "AssignmentAttachment" x WHERE x.id = f.id
			)
		`, uid).Error; err != nil {
			return err
		}

		var size int64

		if err := tx.Raw(`
			SELECT COALESCE(SUM(octet_length(content)), 0)
			FROM "File" WHERE "userId" = ?
		`, uid).Row().Scan(&size); err != nil {
			return err
		}

		if size+int64(len(content)) > 100*1024*1024 {
			return workspaceInvalid
		}

		switch kind {
		case "material":
			if !validUUID(course) {
				return workspaceInvalid
			}

			var count int64

			if err := tx.Model(&Course{}).Where(
				`id = ? AND "userId" = ?`,
				course, uid,
			).Count(&count).Error; err != nil {
				return err
			}

			if count != 1 {
				return workspaceForbidden
			}

			var folderValue any

			if folder != "" {
				if err := tx.Raw(`
					SELECT count(*) FROM "Folder"
					WHERE id = ? AND "userId" = ?
				`, folder, uid).Row().Scan(&count); err != nil {
					return err
				}

				if count != 1 {
					return workspaceForbidden
				}

				folderValue = folder
			}

			if err := tx.Exec(`
				INSERT INTO "File" (
					id, "userId", name, content
				)
				VALUES (?, ?, ?, ?)
			`, id, uid, name, content).Error; err != nil {
				return err
			}

			return tx.Exec(`
				INSERT INTO "Material" (
					id, "courseId", "folderId", title
				)
				VALUES (?, ?, ?, ?)
			`, id, course, folderValue, title).Error

		case "assignment":
			var count int64

			if err := tx.Model(&Assignment{}).Where(
				`id = ? AND "userId" = ?`,
				assignment, uid,
			).Count(&count).Error; err != nil {
				return err
			}

			if count != 1 {
				return workspaceForbidden
			}

			if err := tx.Exec(`
				INSERT INTO "File" (
					id, "userId", name, content
				)
				VALUES (?, ?, ?, ?)
			`, id, uid, name, content).Error; err != nil {
				return err
			}

			return tx.Exec(`
				INSERT INTO "AssignmentAttachment" (
					id, "assignmentId"
				)
				VALUES (?, ?)
			`, id, assignment).Error

		case "group":
			if err := lockGroup(tx, group, uid, false); err != nil {
				return err
			}

			if err := tx.Exec(`
				INSERT INTO "File" (
					id, "userId", "groupId", name, content
				)
				VALUES (?, ?, ?, ?, ?)
			`, id, uid, group, name, content).Error; err != nil {
				return err
			}

			return groupLog(tx, group, uid, "Mengunggah lampiran")

		default:
			return workspaceInvalid
		}
	})

	if err != nil {
		a.workspaceError(c, err)
		return
	}

	c.JSON(201, gin.H{
		"id":   id,
		"name": name,
	})
}

func (a *App) downloadWorkspaceFile(c *gin.Context) {
	uid := authUser(c).UserID
	id := c.Param("id")

	if !validUUID(id) {
		a.abort(c, 400, "ID file tidak valid")
		return
	}

	var file struct {
		Name    string
		Content []byte
	}

	result := a.DB.Session(
		&gorm.Session{Logger: logger.Discard},
	).Raw(`
		SELECT f.name, f.content FROM "File" f
		WHERE f.id = ?
		AND (
			(
				f."groupId" IS NULL AND f."userId" = ?
				AND (
					EXISTS (
						SELECT 1 FROM "Material" m WHERE m.id = f.id
					)
					OR EXISTS (
						SELECT 1 FROM "AssignmentAttachment" x
						WHERE x.id = f.id
					)
				)
			)
			OR EXISTS (
				SELECT 1 FROM "GroupMember" m
				WHERE m."groupId" = f."groupId"
				AND m."userId" = ?
			)
		)
	`, id, uid, uid).Scan(&file)

	if result.Error != nil {
		a.fail(c, result.Error)
		return
	}

	if result.RowsAffected != 1 {
		a.abort(c, 404, "File tidak ditemukan")
		return
	}

	c.Header(
		"Content-Disposition",
		mime.FormatMediaType(
			"attachment",
			map[string]string{"filename": file.Name},
		),
	)

	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, no-store")

	c.Data(200, "application/octet-stream", file.Content)
}
