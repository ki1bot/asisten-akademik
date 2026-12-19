package main

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type createAssignmentRequest struct {
	CourseID      string  `json:"courseId"`
	Title         string  `json:"title"`
	Description   *string `json:"description"`
	Deadline      string  `json:"deadline"`
	Priority      string  `json:"priority"`
	Status        string  `json:"status"`
	AttachmentURL *string `json:"attachmentUrl"`
	ReminderAt    *string `json:"reminderAt"`
}

type updateAssignmentRequest struct {
	CourseID      Optional[string] `json:"courseId"`
	Title         Optional[string] `json:"title"`
	Description   Optional[string] `json:"description"`
	Deadline      Optional[string] `json:"deadline"`
	Priority      Optional[string] `json:"priority"`
	Status        Optional[string] `json:"status"`
	AttachmentURL Optional[string] `json:"attachmentUrl"`
	ReminderAt    Optional[string] `json:"reminderAt"`
}

type requiredStringField struct {
	target *string
	value  Optional[string]
	label  string
}

func (a *App) mergeRequiredStrings(
	c *gin.Context,
	fields ...requiredStringField,
) bool {
	for _, field := range fields {
		if !field.value.Set {
			continue
		}

		if field.value.Null {
			a.abort(
				c,
				http.StatusBadRequest,
				field.label+" tidak boleh null",
			)

			return false
		}

		*field.target = field.value.Value
	}

	return true
}

func mergeNullableString(
	current *string,
	next Optional[string],
) *string {
	if !next.Set {
		return current
	}

	if next.Null {
		return nil
	}

	return &next.Value
}

func isoTimePointer(value *time.Time) *string {
	if value == nil {
		return nil
	}

	raw := value.UTC().Format(time.RFC3339Nano)

	return &raw
}

func (a *App) listAssignments(c *gin.Context) {
	user := authUser(c)

	if err := a.updateOverdue(user.UserID); err != nil {
		a.fail(c, err)
		return
	}

	query := a.DB.Where(
		`"Assignment"."userId" = ?`,
		user.UserID,
	)

	if value := c.Query("courseId"); value != "" {
		if !validUUID(value) {
			a.abort(c, http.StatusBadRequest, "Mata kuliah tidak valid")
			return
		}

		query = query.Where(`"Assignment"."courseId" = ?`, value)
	}

	if value := c.Query("status"); value != "" {
		if !contains([]string{
			"TODO",
			"IN_PROGRESS",
			"SUBMITTED",
			"COMPLETED",
			"OVERDUE",
		}, value) {
			a.abort(c, http.StatusBadRequest, "Status tugas tidak valid")
			return
		}

		query = query.Where(`"Assignment".status = ?`, value)
	}

	if value := c.Query("priority"); value != "" {
		if !contains([]string{
			"LOW",
			"MEDIUM",
			"HIGH",
			"URGENT",
		}, value) {
			a.abort(c, http.StatusBadRequest, "Prioritas tugas tidak valid")
			return
		}

		query = query.Where(`"Assignment".priority = ?`, value)
	}

	items := make([]Assignment, 0)

	if err := query.
		Preload("Course.Semester").
		Order(`"Assignment".deadline ASC, "Assignment".priority DESC`).
		Find(&items).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, items)
}

func (a *App) getAssignment(c *gin.Context) {
	user := authUser(c)

	if err := a.updateOverdue(user.UserID); err != nil {
		a.fail(c, err)
		return
	}

	id := c.Param("id")

	if !validUUID(id) {
		a.abort(c, http.StatusBadRequest, "Tugas tidak valid")
		return
	}

	var item Assignment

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

func (a *App) createAssignment(c *gin.Context) {
	user := authUser(c)

	var req createAssignmentRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		a.abort(c, http.StatusBadRequest, "Payload tidak valid")
		return
	}

	item, message, err := a.validateAssignmentValues(
		user.UserID,
		req.CourseID,
		req.Title,
		req.Description,
		req.Deadline,
		req.Priority,
		req.Status,
		req.AttachmentURL,
		req.ReminderAt,
		nil,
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

func (a *App) updateAssignment(c *gin.Context) {
	user := authUser(c)

	id := c.Param("id")

	if !validUUID(id) {
		a.abort(c, http.StatusBadRequest, "Tugas tidak valid")
		return
	}

	var existing Assignment

	if err := a.DB.
		Where(`id = ? AND "userId" = ?`, id, user.UserID).
		First(&existing).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	var req updateAssignmentRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		a.abort(c, http.StatusBadRequest, "Payload tidak valid")
		return
	}

	courseID := existing.CourseID
	title := existing.Title
	deadline := existing.Deadline.UTC().Format(time.RFC3339Nano)
	priority := existing.Priority
	status := existing.Status

	if !a.mergeRequiredStrings(
		c,
		requiredStringField{&courseID, req.CourseID, "Mata kuliah"},
		requiredStringField{&title, req.Title, "Judul tugas"},
		requiredStringField{&deadline, req.Deadline, "Deadline"},
		requiredStringField{&priority, req.Priority, "Prioritas"},
		requiredStringField{&status, req.Status, "Status"},
	) {
		return
	}

	item, message, err := a.validateAssignmentValues(
		user.UserID,
		courseID,
		title,
		mergeNullableString(existing.Description, req.Description),
		deadline,
		priority,
		status,
		mergeNullableString(existing.AttachmentURL, req.AttachmentURL),
		mergeNullableString(
			isoTimePointer(existing.ReminderAt),
			req.ReminderAt,
		),
		existing.SubmittedAt,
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
			"courseId":      item.CourseID,
			"title":         item.Title,
			"description":   item.Description,
			"deadline":      item.Deadline,
			"priority":      item.Priority,
			"status":        item.Status,
			"attachmentUrl": item.AttachmentURL,
			"reminderAt":    item.ReminderAt,
			"submittedAt":   item.SubmittedAt,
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

func (a *App) deleteAssignment(c *gin.Context) {
	a.deleteOwned(
		c,
		&Assignment{},
		"Tugas",
		"Tugas berhasil dihapus",
	)
}
