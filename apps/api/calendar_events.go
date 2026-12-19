package main

import (
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

type CalendarEvent struct {
	ID         string     `json:"id"`
	Type       string     `json:"type"`
	Title      string     `json:"title"`
	CourseName string     `json:"courseName"`
	Date       string     `json:"date"`
	StartAt    time.Time  `json:"startAt"`
	EndAt      *time.Time `json:"endAt"`
	AllDay     bool       `json:"allDay"`
	Room       string     `json:"room"`
	Status     string     `json:"status,omitempty"`
	ReminderAt *time.Time `json:"reminderAt"`
	sourceID   string
	updatedAt  time.Time
}

func calendarDay(t time.Time, loc *time.Location) time.Time {
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, loc)
}

func calendarClock(day time.Time, clock string) (time.Time, bool) {
	value, err := time.ParseInLocation(
		"2006-01-02 15:04",
		day.Format("2006-01-02")+" "+clock,
		day.Location(),
	)

	return value, err == nil
}

func calendarWeekday(t time.Time) int {
	if t.Weekday() == time.Sunday {
		return 7
	}

	return int(t.Weekday())
}

func calendarText(p *string) string {
	if p == nil {
		return ""
	}

	return *p
}

func calendarCourse(course *Course, userID string) bool {
	return course != nil && course.UserID == userID
}

func scheduleCalendarEvents(
	schedule Schedule,
	from, to time.Time,
	loc *time.Location,
) []CalendarEvent {
	result := make([]CalendarEvent, 0)

	if !calendarCourse(schedule.Course, schedule.UserID) ||
		schedule.Course.Semester == nil ||
		schedule.Course.Semester.UserID != schedule.UserID {
		return result
	}

	semester := schedule.Course.Semester
	first := calendarDay(semester.StartDate, loc)
	last := calendarDay(semester.EndDate, loc)
	day := calendarDay(from, loc)

	if day.Before(first) {
		day = first
	}

	room := calendarText(schedule.Room)

	if room == "" {
		room = calendarText(schedule.Course.Room)
	}

	for ; day.Before(to) && !day.After(last); day = day.AddDate(0, 0, 1) {
		if calendarWeekday(day) != schedule.DayOfWeek {
			continue
		}

		start, ok := calendarClock(day, schedule.StartTime)
		end, endOK := calendarClock(day, schedule.EndTime)

		if !ok ||
			!endOK ||
			!end.After(start) ||
			start.Before(from) ||
			!start.Before(to) {
			continue
		}

		var reminder *time.Time

		if schedule.ReminderMinutes != nil {
			value := start.Add(
				-time.Duration(*schedule.ReminderMinutes) * time.Minute,
			)

			reminder = &value
		}

		date := day.Format("2006-01-02")

		result = append(result, CalendarEvent{
			ID:         "schedule-" + schedule.ID + "-" + date,
			Type:       "SCHEDULE",
			Title:      schedule.Course.Name,
			CourseName: schedule.Course.Name,
			Date:       date,
			StartAt:    start,
			EndAt:      &end,
			Room:       room,
			ReminderAt: reminder,
			sourceID:   schedule.ID,
			updatedAt:  schedule.UpdatedAt,
		})
	}

	return result
}

func assignmentCalendarEvent(
	assignment Assignment,
	loc *time.Location,
) (CalendarEvent, bool) {
	if !calendarCourse(assignment.Course, assignment.UserID) {
		return CalendarEvent{}, false
	}

	start := assignment.Deadline.In(loc)
	reminder := assignment.ReminderAt

	if assignment.Status == "COMPLETED" ||
		assignment.Status == "SUBMITTED" {
		reminder = nil
	}

	return CalendarEvent{
		ID:         "assignment-" + assignment.ID,
		Type:       "ASSIGNMENT",
		Title:      assignment.Title,
		CourseName: assignment.Course.Name,
		Date:       start.Format("2006-01-02"),
		StartAt:    start,
		Status:     assignment.Status,
		ReminderAt: reminder,
		sourceID:   assignment.ID,
		updatedAt:  assignment.UpdatedAt,
	}, true
}

func examCalendarEvent(
	exam Exam,
	loc *time.Location,
) (CalendarEvent, bool) {
	if !calendarCourse(exam.Course, exam.UserID) {
		return CalendarEvent{}, false
	}

	day := calendarDay(exam.ExamDate, loc)
	start := day

	var end *time.Time

	allDay := exam.StartTime == nil

	if allDay {
		value := day.AddDate(0, 0, 1)
		end = &value
	} else {
		value, ok := calendarClock(day, *exam.StartTime)

		if !ok {
			return CalendarEvent{}, false
		}

		start = value

		if exam.EndTime != nil {
			value, ok := calendarClock(day, *exam.EndTime)

			if ok && value.After(start) {
				end = &value
			}
		}
	}

	return CalendarEvent{
		ID:         "exam-" + exam.ID,
		Type:       "EXAM",
		Title:      exam.Title,
		CourseName: exam.Course.Name,
		Date:       day.Format("2006-01-02"),
		StartAt:    start,
		EndAt:      end,
		AllDay:     allDay,
		Room:       calendarText(exam.Room),
		ReminderAt: exam.ReminderAt,
		sourceID:   exam.ID,
		updatedAt:  exam.UpdatedAt,
	}, true
}

func buildCalendarEvents(
	schedules []Schedule,
	assignments []Assignment,
	exams []Exam,
	from, to time.Time,
	loc *time.Location,
) []CalendarEvent {
	events := make([]CalendarEvent, 0)

	for _, schedule := range schedules {
		events = append(
			events,
			scheduleCalendarEvents(schedule, from, to, loc)...,
		)
	}

	appendEvent := func(event CalendarEvent, ok bool) {
		if ok &&
			!event.StartAt.Before(from) &&
			event.StartAt.Before(to) {
			events = append(events, event)
		}
	}

	for _, assignment := range assignments {
		appendEvent(assignmentCalendarEvent(assignment, loc))
	}

	for _, exam := range exams {
		appendEvent(examCalendarEvent(exam, loc))
	}

	sort.Slice(events, func(i, j int) bool {
		if events[i].StartAt.Equal(events[j].StartAt) {
			return events[i].ID < events[j].ID
		}

		return events[i].StartAt.Before(events[j].StartAt)
	})

	return events
}

func escapeICSText(value string) string {
	value = strings.ReplaceAll(value, "\r\n", "\n")
	value = strings.ReplaceAll(value, "\r", "\n")

	return strings.NewReplacer(
		`\`, `\\`,
		";", `\;`,
		",", `\,`,
		"\n", `\n`,
	).Replace(value)
}

func foldICSLine(line string) string {
	var b strings.Builder

	bytes := 0

	for _, r := range line {
		size := utf8.RuneLen(r)

		if bytes+size > 75 {
			b.WriteString("\r\n ")
			bytes = 1
		}

		b.WriteRune(r)
		bytes += size
	}

	b.WriteString("\r\n")

	return b.String()
}

func buildICS(events []CalendarEvent, stamp time.Time) string {
	var b strings.Builder

	add := func(line string) {
		b.WriteString(foldICSLine(line))
	}

	utc := func(t time.Time) string {
		return t.UTC().Format("20060102T150405Z")
	}

	add("BEGIN:VCALENDAR")
	add("VERSION:2.0")
	add("PRODID:-//KampusHub//Academic Calendar//ID")
	add("CALSCALE:GREGORIAN")
	add("METHOD:PUBLISH")

	for _, event := range events {
		add("BEGIN:VEVENT")
		add("UID:" + event.ID + "@kampushub.local")
		add("DTSTAMP:" + utc(stamp))

		if event.AllDay {
			add("DTSTART;VALUE=DATE:" + event.StartAt.Format("20060102"))

			if event.EndAt != nil {
				add("DTEND;VALUE=DATE:" + event.EndAt.Format("20060102"))
			}
		} else {
			add("DTSTART:" + utc(event.StartAt))

			if event.EndAt != nil {
				add("DTEND:" + utc(*event.EndAt))
			}
		}

		add("SUMMARY:" + escapeICSText(event.Title))

		add("DESCRIPTION:" + escapeICSText(
			fmt.Sprintf("%s | %s", event.Type, event.CourseName),
		))

		if event.Room != "" {
			add("LOCATION:" + escapeICSText(event.Room))
		}

		if event.ReminderAt != nil &&
			!event.ReminderAt.After(event.StartAt) {
			seconds := int64(
				event.StartAt.Sub(*event.ReminderAt) / time.Second,
			)

			add("BEGIN:VALARM")
			add(fmt.Sprintf("TRIGGER:-PT%dS", seconds))
			add("ACTION:DISPLAY")
			add("DESCRIPTION:" + escapeICSText(event.Title))
			add("END:VALARM")
		}

		add("END:VEVENT")
	}

	add("END:VCALENDAR")

	return b.String()
}

func isReminderDue(event CalendarEvent, now time.Time) bool {
	if event.ReminderAt == nil || event.ReminderAt.After(now) {
		return false
	}

	cutoff := event.StartAt.Add(time.Minute)

	if event.AllDay && event.EndAt != nil {
		cutoff = *event.EndAt
	}

	return now.Before(cutoff)
}
