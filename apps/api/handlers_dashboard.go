package main

import (
	"errors"
	"math"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func (a *App) dashboard(c *gin.Context) {
	uid := authUser(c).UserID

	if err := a.updateOverdue(uid); err != nil {
		a.fail(c, err)
		return
	}

	loc := a.userLocation(uid)
	now := time.Now().In(loc)
	today := calendarDay(now, loc)
	limit := now.AddDate(0, 0, a.Config.DashboardUpcomingDays)

	semester, hasSemester, err := a.activeSemester(uid)
	if err != nil {
		a.fail(c, err)
		return
	}

	todaySchedules, err := a.dashboardSchedules(
		uid, semester, hasSemester, today,
	)
	if err != nil {
		a.fail(c, err)
		return
	}

	assignmentQuery := func() *gorm.DB {
		return a.dashboardCourseQuery(
			&Assignment{}, "Assignment", uid, semester, hasSemester,
		)
	}

	upcoming := make([]Assignment, 0)

	if err := assignmentQuery().
		Where(
			`"Assignment".deadline >= ? AND "Assignment".deadline <= ? AND "Assignment".status IN ?`,
			now.UTC(),
			limit.UTC(),
			[]string{"TODO", "IN_PROGRESS"},
		).
		Preload("Course").
		Order(`"Assignment".deadline ASC`).
		Limit(8).
		Find(&upcoming).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	overdue := make([]Assignment, 0)

	if err := assignmentQuery().
		Where(`"Assignment".status = ?`, "OVERDUE").
		Preload("Course").
		Order(`"Assignment".deadline ASC`).
		Limit(8).
		Find(&overdue).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	var overdueCount int64

	if err := assignmentQuery().
		Where(`"Assignment".status = ?`, "OVERDUE").
		Count(&overdueCount).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	exams, err := a.dashboardExams(
		uid, semester, hasSemester, now, limit, loc,
	)
	if err != nil {
		a.fail(c, err)
		return
	}

	attendanceQuery := a.dashboardCourseQuery(
		&Attendance{}, "Attendance", uid, semester, hasSemester,
	)

	if hasSemester {
		attendanceQuery = attendanceQuery.Where(
			`"Attendance"."meetingDate" >= ? AND "Attendance"."meetingDate" <= ?`,
			semester.StartDate,
			semester.EndDate,
		)
	}

	attendance, err := attendanceSummaryFromQuery(attendanceQuery)
	if err != nil {
		a.fail(c, err)
		return
	}

	gpa, err := a.gpaData(uid, semester.ID)
	if err != nil {
		a.fail(c, err)
		return
	}

	var totals struct {
		Total     int64
		Completed int64
	}

	if err := assignmentQuery().
		Select(
			`COUNT(*) AS total, COUNT(*) FILTER (WHERE "Assignment".status IN ('SUBMITTED', 'COMPLETED')) AS completed`,
		).
		Scan(&totals).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	percentage := 0.0

	if totals.Total > 0 {
		percentage = math.Round(
			float64(totals.Completed)/
				float64(totals.Total)*10000,
		) / 100
	}

	notifications := make([]Notification, 0)

	if err := a.DB.
		Where(`"userId" = ? AND "readAt" IS NULL`, uid).
		Order(`"createdAt" DESC`).
		Limit(8).
		Find(&notifications).
		Error; err != nil {
		a.fail(c, err)
		return
	}

	groupActivity, err := a.dashboardGroupActivity(c, uid)
	if err != nil {
		a.fail(c, err)
		return
	}

	var activeSemester any

	if hasSemester {
		var courseCount int64

		if err := a.DB.
			Model(&Course{}).
			Where(
				`"userId" = ? AND "semesterId" = ?`,
				uid,
				semester.ID,
			).
			Count(&courseCount).
			Error; err != nil {
			a.fail(c, err)
			return
		}

		semester.Count = &SemesterCount{
			Courses: courseCount,
		}

		activeSemester = semester
	}

	c.Header("Cache-Control", "private, no-store")

	c.JSON(http.StatusOK, gin.H{
		"activeSemester":      activeSemester,
		"todaySchedules":      todaySchedules,
		"upcomingAssignments": upcoming,
		"overdueAssignments":  overdue,
		"overdueCount":        overdueCount,
		"upcomingExams":       exams,
		"attendance":          attendance,
		"gpa":                 gpa,
		"notifications":       notifications,
		"groupActivity":       groupActivity,
		"upcomingDays":        a.Config.DashboardUpcomingDays,
		"timezone":            loc.String(),
		"productivity": gin.H{
			"totalAssignments":     totals.Total,
			"completedAssignments": totals.Completed,
			"completionPercentage": percentage,
		},
	})
}

func (a *App) userLocation(userID string) *time.Location {
	var profile Profile

	_ = a.DB.
		Where(`"userId" = ?`, userID).
		First(&profile).
		Error

	if profile.Timezone != "" {
		if loc, err := time.LoadLocation(profile.Timezone); err == nil {
			return loc
		}
	}

	if loc, err := time.LoadLocation("Asia/Jakarta"); err == nil {
		return loc
	}

	return time.FixedZone("Asia/Jakarta", 7*60*60)
}

func (a *App) activeSemester(userID string) (Semester, bool, error) {
	var semester Semester

	err := a.DB.
		Where(`"userId" = ? AND "isActive" = true`, userID).
		Order(`"startDate" DESC`).
		First(&semester).
		Error

	if errors.Is(err, gorm.ErrRecordNotFound) {
		return Semester{}, false, nil
	}

	return semester, err == nil, err
}

func (a *App) dashboardCourseQuery(
	model any,
	table string,
	uid string,
	semester Semester,
	hasSemester bool,
) *gorm.DB {
	query := a.DB.
		Model(model).
		Joins(
			`JOIN "Course" ON "Course".id = "`+table+`"."courseId"`,
		).
		Where(
			`"`+table+`"."userId" = ? AND "Course"."userId" = ?`,
			uid,
			uid,
		)

	if !hasSemester {
		return query.Where("1 = 0")
	}

	return query.Where(`"Course"."semesterId" = ?`, semester.ID)
}

func (a *App) dashboardSchedules(
	uid string,
	semester Semester,
	hasSemester bool,
	today time.Time,
) ([]Schedule, error) {
	items := make([]Schedule, 0)

	if !hasSemester ||
		today.Before(calendarDay(semester.StartDate, today.Location())) ||
		today.After(calendarDay(semester.EndDate, today.Location())) {
		return items, nil
	}

	err := a.dashboardCourseQuery(
		&Schedule{}, "Schedule", uid, semester, hasSemester,
	).
		Where(`"Schedule"."dayOfWeek" = ?`, calendarWeekday(today)).
		Preload("Course").
		Order(`"Schedule"."startTime" ASC`).
		Find(&items).
		Error

	return items, err
}

func (a *App) dashboardExams(
	uid string,
	semester Semester,
	hasSemester bool,
	now time.Time,
	limit time.Time,
	loc *time.Location,
) ([]Exam, error) {
	items := make([]Exam, 0)

	from := calendarDay(now, loc)
	to := calendarDay(limit, loc).AddDate(0, 0, 1)

	err := a.dashboardCourseQuery(
		&Exam{}, "Exam", uid, semester, hasSemester,
	).
		Where(
			`"Exam"."examDate" >= ? AND "Exam"."examDate" < ?`,
			from.UTC(),
			to.UTC(),
		).
		Preload("Course").
		Order(`"Exam"."examDate" ASC, "Exam"."startTime" ASC NULLS FIRST`).
		Find(&items).
		Error

	if err != nil {
		return nil, err
	}

	result := make([]Exam, 0, 8)

	for _, exam := range items {
		event, ok := examCalendarEvent(exam, loc)

		if !ok || event.StartAt.After(limit) {
			continue
		}

		if event.EndAt != nil && !event.EndAt.After(now) ||
			event.EndAt == nil && event.StartAt.Before(now) {
			continue
		}

		result = append(result, exam)

		if len(result) == 8 {
			break
		}
	}

	return result, nil
}

func (a *App) dashboardGroupActivity(
	c *gin.Context,
	uid string,
) (any, error) {
	return workspaceRows(
		a.DB.WithContext(c.Request.Context()),
		`
		SELECT l.id, l."groupId", g.name AS "groupName", l.action,
			COALESCE(p.name, 'Pengguna') AS name,
			l."createdAt" AT TIME ZONE 'UTC' AS "createdAt"
		FROM "ActivityLog" l
		JOIN "Group" g ON g.id = l."groupId"
		JOIN "GroupMember" m
			ON m."groupId" = g.id AND m."userId" = ?
		LEFT JOIN "Profile" p ON p."userId" = l."userId"
		ORDER BY l."createdAt" DESC, l.id DESC
		LIMIT 8
		`,
		uid,
	)
}
