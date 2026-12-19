package main

import (
	"errors"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type backupTable struct {
	table string
	query string
}

var personalBackupTables = []backupTable{
	{"Semester", `SELECT * FROM "Semester" WHERE "userId" = ?`},
	{"Course", `SELECT * FROM "Course" WHERE "userId" = ?`},
	{"Schedule", `SELECT * FROM "Schedule" WHERE "userId" = ?`},
	{"Assignment", `SELECT * FROM "Assignment" WHERE "userId" = ?`},
	{"Exam", `SELECT * FROM "Exam" WHERE "userId" = ?`},
	{"Attendance", `SELECT * FROM "Attendance" WHERE "userId" = ?`},
	{"Grade", `SELECT * FROM "Grade" WHERE "userId" = ?`},
	{
		"GradeComponent",
		`SELECT gc.* FROM "GradeComponent" gc
		JOIN "Grade" g ON g.id = gc."gradeId"
		WHERE g."userId" = ?`,
	},
	{"Folder", `SELECT * FROM "Folder" WHERE "userId" = ?`},
	{
		"Note",
		`SELECT * FROM "Note"
		WHERE "userId" = ? AND "groupId" IS NULL`,
	},
	{
		"File",
		`SELECT * FROM "File"
		WHERE "userId" = ? AND "groupId" IS NULL`,
	},
	{
		"Material",
		`SELECT m.* FROM "Material" m
		JOIN "File" f ON f.id = m.id
		WHERE f."userId" = ? AND f."groupId" IS NULL`,
	},
	{
		"AssignmentAttachment",
		`SELECT x.* FROM "AssignmentAttachment" x
		JOIN "File" f ON f.id = x.id
		WHERE f."userId" = ? AND f."groupId" IS NULL`,
	},
}

func lockBackupTables(tx *gorm.DB) error {
	return tx.Exec(`
		LOCK TABLE "Semester", "Course", "Schedule",
			"Assignment", "Exam", "Attendance",
			"Grade", "GradeComponent", "Folder", "Note",
			"File", "Material", "AssignmentAttachment"
		IN SHARE ROW EXCLUSIVE MODE
	`).Error
}

func (a *App) listBackups(c *gin.Context) {
	raw, err := workspaceRows(a.DB, `
		SELECT id, "createdAt" FROM "PersonalBackup"
		WHERE "userId" = ? ORDER BY "createdAt" DESC
	`, authUser(c).UserID)

	if err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(200, raw)
}

func (a *App) createBackup(c *gin.Context) {
	uid := authUser(c).UserID
	id := uuid.NewString()

	err := a.DB.Transaction(func(tx *gorm.DB) error {
		var user User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where(
			"id = ?", uid,
		).First(&user).Error; err != nil {
			return err
		}

		var count int64

		if err := tx.Raw(`
			SELECT count(*) FROM "PersonalBackup"
			WHERE "userId" = ?
		`, uid).Row().Scan(&count); err != nil {
			return err
		}

		if count >= 3 {
			return workspaceInvalid
		}

		if err := lockBackupTables(tx); err != nil {
			return err
		}

		if err := tx.Exec(`
			INSERT INTO "PersonalBackup" (
				id, "userId", data
			)
			VALUES (?, ?, '{}'::jsonb)
		`, id, uid).Error; err != nil {
			return err
		}

		for _, item := range personalBackupTables {
			err := tx.Exec(`
				UPDATE "PersonalBackup"
				SET data = data || jsonb_build_object(
					?::text,
					(
						SELECT COALESCE(
							jsonb_agg(to_jsonb(q)), '[]'::jsonb
						)
						FROM (`+item.query+`) q
					)
				)
				WHERE id = ?
			`, item.table, uid, id).Error

			if err != nil {
				return err
			}
		}

		return nil
	})

	if err != nil {
		a.workspaceError(c, err)
		return
	}

	c.JSON(201, gin.H{"id": id})
}

func (a *App) restoreBackup(c *gin.Context) {
	var req struct {
		Confirm bool `json:"confirm"`
	}

	if !validUUID(c.Param("id")) ||
		c.ShouldBindJSON(&req) != nil ||
		!req.Confirm {
		a.abort(c, 400, "Konfirmasi pemulihan wajib")
		return
	}

	uid := authUser(c).UserID
	id := c.Param("id")

	err := a.DB.Transaction(func(tx *gorm.DB) error {
		var user User

		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where(
			"id = ?", uid,
		).First(&user).Error; err != nil {
			return err
		}

		var found struct {
			ID string
		}

		result := tx.Raw(`
			SELECT id FROM "PersonalBackup"
			WHERE id = ? AND "userId" = ?
			FOR UPDATE
		`, id, uid).Scan(&found)

		if result.Error != nil {
			return result.Error
		}

		if result.RowsAffected != 1 {
			return gorm.ErrRecordNotFound
		}

		if err := lockBackupTables(tx); err != nil {
			return err
		}

		for _, query := range []string{
			`DELETE FROM "File"
			 WHERE "userId" = ? AND "groupId" IS NULL`,
			`DELETE FROM "Note"
			 WHERE "userId" = ? AND "groupId" IS NULL`,
			`DELETE FROM "Folder" WHERE "userId" = ?`,
			`DELETE FROM "Semester" WHERE "userId" = ?`,
		} {
			if err := tx.Exec(query, uid).Error; err != nil {
				return err
			}
		}

		for _, item := range personalBackupTables {
			table := `"` + item.table + `"`

			err := tx.Exec(`
				INSERT INTO `+table+`
				SELECT * FROM jsonb_populate_recordset(
					NULL::`+table+`,
					(
						SELECT data -> ?::text
						FROM "PersonalBackup"
						WHERE id = ? AND "userId" = ?
					)
				)
			`, item.table, id, uid).Error

			if err != nil {
				return err
			}
		}

		return nil
	})

	if err != nil {
		a.workspaceError(c, err)
		return
	}

	c.JSON(200, gin.H{
		"message": "Data akademik pribadi dipulihkan",
	})
}

func (a *App) deleteBackup(c *gin.Context) {
	if !validUUID(c.Param("id")) {
		a.abort(c, 400, "Backup tidak valid")
		return
	}

	err := checkedExec(a.DB, `
		DELETE FROM "PersonalBackup"
		WHERE id = ? AND "userId" = ?
	`, c.Param("id"), authUser(c).UserID)

	if err != nil {
		a.workspaceError(c, err)
		return
	}

	c.JSON(200, gin.H{
		"message": "Backup dihapus",
	})
}

func (a *App) syncAssignment(c *gin.Context) {
	var req struct {
		ID        string    `json:"id"`
		Status    string    `json:"status"`
		UpdatedAt time.Time `json:"updatedAt"`
	}

	if c.ShouldBindJSON(&req) != nil ||
		!validUUID(req.ID) ||
		req.UpdatedAt.IsZero() ||
		!contains(
			[]string{"TODO", "IN_PROGRESS", "SUBMITTED", "COMPLETED"},
			req.Status,
		) {
		a.abort(c, 400, "Data sinkronisasi tidak valid")
		return
	}

	uid := authUser(c).UserID
	conflict := errors.New("conflict")

	var item Assignment

	err := a.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(
			clause.Locking{Strength: "UPDATE"},
		).Where(
			`id = ? AND "userId" = ?`,
			req.ID, uid,
		).First(&item).Error; err != nil {
			return err
		}

		status := req.Status

		if item.Deadline.Before(time.Now()) &&
			(status == "TODO" || status == "IN_PROGRESS") {
			status = "OVERDUE"
		}

		if item.Status == status {
			return nil
		}

		if !item.UpdatedAt.Equal(req.UpdatedAt) {
			return conflict
		}

		var submittedAt *time.Time

		if status == "COMPLETED" || status == "SUBMITTED" {
			submittedAt = item.SubmittedAt

			if submittedAt == nil {
				now := time.Now().UTC()
				submittedAt = &now
			}
		}

		return tx.Model(&item).Updates(map[string]any{
			"status":      status,
			"submittedAt": submittedAt,
		}).Error
	})

	if errors.Is(err, conflict) {
		a.abort(c, 409, "Tugas telah diubah di perangkat lain")
		return
	}

	if err != nil {
		a.workspaceError(c, err)
		return
	}

	c.JSON(200, item)
}
