package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func (a *App) extendedRouter() *gin.Engine {
	router := a.router()

	secured := router.Group("/api", a.authMiddleware())
	secured.GET("/calendar", a.academicCalendar)

	return router
}

func (a *App) academicData(
	ctx context.Context,
	userID string,
) ([]Schedule, []Assignment, []Exam, error) {
	db := a.DB.WithContext(ctx)

	var schedules []Schedule
	var assignments []Assignment
	var exams []Exam

	if err := db.
		Where(`"userId" = ?`, userID).
		Preload("Course.Semester").
		Find(&schedules).
		Error; err != nil {
		return nil, nil, nil, err
	}

	if err := db.
		Where(`"userId" = ?`, userID).
		Preload("Course").
		Find(&assignments).
		Error; err != nil {
		return nil, nil, nil, err
	}

	if err := db.
		Where(`"userId" = ?`, userID).
		Preload("Course").
		Find(&exams).
		Error; err != nil {
		return nil, nil, nil, err
	}

	return schedules, assignments, exams, nil
}

func (a *App) academicCalendar(c *gin.Context) {
	user := authUser(c)
	loc := a.userLocation(user.UserID)

	month := c.DefaultQuery(
		"month",
		time.Now().In(loc).Format("2006-01"),
	)

	from, err := time.ParseInLocation("2006-01", month, loc)

	if err != nil ||
		from.Format("2006-01") != month ||
		from.Year() < 1900 ||
		from.Year() > 9998 {
		a.abort(c, http.StatusBadRequest, "Bulan harus berformat YYYY-MM")
		return
	}

	format := c.DefaultQuery("format", "json")

	if format != "json" && format != "ics" {
		a.abort(c, http.StatusBadRequest, "Format kalender tidak valid")
		return
	}

	if err := a.updateOverdue(user.UserID); err != nil {
		a.fail(c, err)
		return
	}

	schedules, assignments, exams, err := a.academicData(
		c.Request.Context(),
		user.UserID,
	)

	if err != nil {
		a.fail(c, err)
		return
	}

	events := buildCalendarEvents(
		schedules,
		assignments,
		exams,
		from,
		from.AddDate(0, 1, 0),
		loc,
	)

	c.Header("Cache-Control", "private, no-store")

	if format == "ics" {
		c.Header(
			"Content-Disposition",
			`attachment; filename="kampushub-`+month+`.ics"`,
		)

		c.Data(
			http.StatusOK,
			"text/calendar; charset=utf-8",
			[]byte(buildICS(events, time.Now())),
		)

		return
	}

	c.JSON(http.StatusOK, gin.H{
		"month":    month,
		"timezone": loc.String(),
		"events":   events,
	})
}

func (a *App) runReminderWorker(ctx context.Context) {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for {
		if err := a.deliverReminders(ctx, time.Now()); err != nil &&
			ctx.Err() == nil {
			log.Printf("reminder worker: %v", err)
		}

		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (a *App) deliverReminders(
	ctx context.Context,
	now time.Time,
) error {
	var userIDs []string

	err := a.DB.WithContext(ctx).Raw(`
		SELECT "userId" FROM "Assignment"
		WHERE "reminderAt" IS NOT NULL
		  AND status IN ('TODO','IN_PROGRESS','OVERDUE')
		UNION
		SELECT "userId" FROM "Exam"
		WHERE "reminderAt" IS NOT NULL
		UNION
		SELECT "userId" FROM "Schedule"
		WHERE "reminderMinutes" IS NOT NULL
	`).Scan(&userIDs).Error

	if err != nil {
		return err
	}

	for _, userID := range userIDs {
		if err := ctx.Err(); err != nil {
			return err
		}

		if err := a.deliverUserReminders(ctx, userID, now); err != nil {
			log.Printf("reminder delivery failed: %v", err)
		}
	}

	return nil
}

func (a *App) deliverUserReminders(
	ctx context.Context,
	userID string,
	now time.Time,
) error {
	loc := a.userLocation(userID)

	schedules, assignments, exams, err := a.academicData(ctx, userID)

	if err != nil {
		return err
	}

	events := make([]CalendarEvent, 0)
	day := calendarDay(now, loc)

	for _, schedule := range schedules {
		events = append(events, scheduleCalendarEvents(
			schedule,
			day.AddDate(0, 0, -1),
			day.AddDate(0, 0, 8),
			loc,
		)...)
	}

	for _, assignment := range assignments {
		if event, ok := assignmentCalendarEvent(assignment, loc); ok {
			events = append(events, event)
		}
	}

	for _, exam := range exams {
		if event, ok := examCalendarEvent(exam, loc); ok {
			events = append(events, event)
		}
	}

	for _, event := range events {
		if !isReminderDue(event, now) {
			continue
		}

		if err := a.deliverCalendarReminder(ctx, userID, event); err != nil {
			return err
		}
	}

	return nil
}

func (a *App) deliverCalendarReminder(
	ctx context.Context,
	userID string,
	event CalendarEvent,
) error {
	var table, prefix string

	switch event.Type {
	case "ASSIGNMENT":
		table, prefix = "Assignment", "Pengingat tugas: "
	case "EXAM":
		table, prefix = "Exam", "Pengingat ujian: "
	case "SCHEDULE":
		table, prefix = "Schedule", "Pengingat kuliah: "
	default:
		return nil
	}

	key := uuid.NewSHA1(
		uuid.NameSpaceOID,
		[]byte(
			userID+"|"+event.ID+"|"+
				event.StartAt.UTC().Format(time.RFC3339Nano),
		),
	).String()

	message := event.CourseName +
		" · " +
		event.StartAt.Format("02/01/2006")

	if !event.AllDay {
		message += " " + event.StartAt.Format("15:04")
	}

	if event.Room != "" {
		message += " · " + event.Room
	}

	return a.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var source struct {
			ID string
		}

		err := tx.
			Table(table).
			Select("id").
			Where(
				`id = ? AND "userId" = ? AND "updatedAt" = ?`,
				event.sourceID,
				userID,
				event.updatedAt,
			).
			Clauses(clause.Locking{Strength: "UPDATE"}).
			Take(&source).
			Error

		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}

		if err != nil {
			return err
		}

		result := tx.Exec(
			`INSERT INTO "ReminderDelivery" (id,"userId")
			 VALUES (?,?)
			 ON CONFLICT (id) DO NOTHING`,
			key,
			userID,
		)

		if result.Error != nil {
			return result.Error
		}

		if result.RowsAffected == 0 {
			return nil
		}

		reminder := event.ReminderAt.UTC()

		return tx.Create(&Notification{
			ID:           uuid.NewString(),
			UserID:       userID,
			Type:         event.Type,
			Title:        prefix + event.Title,
			Message:      message,
			ScheduledFor: &reminder,
		}).Error
	})
}
