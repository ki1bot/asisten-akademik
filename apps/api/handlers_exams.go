package main

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type createExamRequest struct {
	CourseID   string  `json:"courseId"`
	Type       string  `json:"type"`
	Title      string  `json:"title"`
	ExamDate   string  `json:"examDate"`
	StartTime  *string `json:"startTime"`
	EndTime    *string `json:"endTime"`
	Room       *string `json:"room"`
	Topics     *string `json:"topics"`
	ReminderAt *string `json:"reminderAt"`
}

type updateExamRequest struct {
	CourseID   Optional[string] `json:"courseId"`
	Type       Optional[string] `json:"type"`
	Title      Optional[string] `json:"title"`
	ExamDate   Optional[string] `json:"examDate"`
	StartTime  Optional[string] `json:"startTime"`
	EndTime    Optional[string] `json:"endTime"`
	Room       Optional[string] `json:"room"`
	Topics     Optional[string] `json:"topics"`
	ReminderAt Optional[string] `json:"reminderAt"`
}

func (a *App) listExams(c *gin.Context) {
	user := authUser(c)

	query := a.DB.Where(`"Exam"."userId" = ?`, user.UserID)

	if value := c.Query("courseId"); value != "" {
		if !validUUID(value) {
			a.abort(c, http.StatusBadRequest, "Mata kuliah tidak valid")
			return
		}

		query = query.Where(`"Exam"."courseId" = ?`, value)
	}

	if value := c.Query("type"); value != "" {
		if !contains([]string{
			"MIDTERM",
			"FINAL",
			"QUIZ",
			"PRACTICUM",
			"PRESENTATION",
			"THESIS_DEFENSE",
		}, value) {
			a.abort(c, http.StatusBadRequest, "Jenis ujian tidak valid")
			return
		}

		query = query.Where(`"Exam".type = ?`, value)
	}

	items := make([]Exam, 0)

	if err := query.
		Preload("Course.Semester").
		Order(`"Exam"."examDate" ASC, "Exam"."startTime" ASC`).
		Find(&items).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, items)
}

func (a *App) getExam(c *gin.Context) {
	user := authUser(c)

	id := c.Param("id")

	if !validUUID(id) {
		a.abort(c, http.StatusBadRequest, "Ujian tidak valid")
		return
	}

	var item Exam

	if err := a.DB.
		Preload("Course.Semester").
		Where(`id = ? AND "userId" = ?`, id, user.UserID).
		First(&item).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, item)
}

func (a *App) createExam(c *gin.Context) {
	user := authUser(c)

	var req createExamRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		a.abort(c, http.StatusBadRequest, "Payload tidak valid")
		return
	}

	item, message, err := a.validateExamValues(
		user.UserID,
		req.CourseID,
		req.Type,
		req.Title,
		req.ExamDate,
		req.StartTime,
		req.EndTime,
		req.Room,
		req.Topics,
		req.ReminderAt,
	)

	if err != nil {
		a.fail(c, err)
		return
	}

	if message != "" {
		a.abort(c, http.StatusBadRequest, message)
		return
	}

	item.ID = uuid.NewString()
	item.UserID = user.UserID

	if err := a.DB.Create(&item).Error; err != nil {
		a.fail(c, err)
		return
	}

	if err := a.DB.
		Preload("Course").
		Where("id = ?", item.ID).
		First(&item).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, item)
}

func (a *App) updateExam(c *gin.Context) {
	user := authUser(c)

	id := c.Param("id")

	if !validUUID(id) {
		a.abort(c, http.StatusBadRequest, "Ujian tidak valid")
		return
	}

	var existing Exam

	if err := a.DB.
		Where(`id = ? AND "userId" = ?`, id, user.UserID).
		First(&existing).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	var req updateExamRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		a.abort(c, http.StatusBadRequest, "Payload tidak valid")
		return
	}

	courseID := existing.CourseID
	examType := existing.Type
	title := existing.Title
	examDate := existing.ExamDate.UTC().Format(time.RFC3339Nano)

	if !a.mergeRequiredStrings(
		c,
		requiredStringField{&courseID, req.CourseID, "Mata kuliah"},
		requiredStringField{&examType, req.Type, "Jenis ujian"},
		requiredStringField{&title, req.Title, "Judul ujian"},
		requiredStringField{&examDate, req.ExamDate, "Tanggal ujian"},
	) {
		return
	}

	item, message, err := a.validateExamValues(
		user.UserID,
		courseID,
		examType,
		title,
		examDate,
		mergeNullableString(existing.StartTime, req.StartTime),
		mergeNullableString(existing.EndTime, req.EndTime),
		mergeNullableString(existing.Room, req.Room),
		mergeNullableString(existing.Topics, req.Topics),
		mergeNullableString(
			isoTimePointer(existing.ReminderAt),
			req.ReminderAt,
		),
	)

	if err != nil {
		a.fail(c, err)
		return
	}

	if message != "" {
		a.abort(c, http.StatusBadRequest, message)
		return
	}

	if err := a.DB.
		Model(&existing).
		Updates(map[string]any{
			"courseId":   item.CourseID,
			"type":       item.Type,
			"title":      item.Title,
			"examDate":   item.ExamDate,
			"startTime":  item.StartTime,
			"endTime":    item.EndTime,
			"room":       item.Room,
			"topics":     item.Topics,
			"reminderAt": item.ReminderAt,
		}).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	if err := a.DB.
		Preload("Course").
		Where("id = ?", id).
		First(&existing).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, existing)
}

func (a *App) deleteExam(c *gin.Context) {
	a.deleteOwned(
		c,
		&Exam{},
		"Ujian",
		"Ujian berhasil dihapus",
	)
}
