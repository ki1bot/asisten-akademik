package main

import (
	"strings"
	"testing"
	"time"
)

func TestAcademicCalendar(t *testing.T) {
	loc := time.FixedZone("Asia/Jakarta", 7*3600)

	from := time.Date(2026, 12, 1, 0, 0, 0, 0, loc)
	to := from.AddDate(0, 1, 0)

	semester := &Semester{
		UserID:    "u",
		StartDate: from,
		EndDate:   from.AddDate(0, 0, 14),
	}

	course := &Course{
		ID:       "c",
		UserID:   "u",
		Name:     "Sains Data",
		Semester: semester,
	}

	minutes := 30

	schedule := Schedule{
		ID:              "s",
		UserID:          "u",
		Course:          course,
		DayOfWeek:       1,
		StartTime:       "08:00",
		EndTime:         "09:00",
		ReminderMinutes: &minutes,
	}

	deadline := time.Date(2026, 12, 9, 17, 0, 0, 0, loc)

	assignment := Assignment{
		ID:       "a",
		UserID:   "u",
		Course:   course,
		Title:    "Tugas, 1",
		Deadline: deadline,
	}

	examTime := "10:00"

	exam := Exam{
		ID:        "e",
		UserID:    "u",
		Course:    course,
		Title:     "UTS",
		ExamDate:  time.Date(2026, 12, 10, 0, 0, 0, 0, loc),
		StartTime: &examTime,
	}

	events := buildCalendarEvents(
		[]Schedule{schedule},
		[]Assignment{assignment},
		[]Exam{exam},
		from,
		to,
		loc,
	)

	if len(events) != 4 {
		t.Fatalf("expected 4 events, got %d", len(events))
	}

	if events[0].Date != "2026-12-07" ||
		events[3].Date != "2026-12-14" {
		t.Fatal("weekly recurrence or sorting incorrect")
	}

	if events[0].ReminderAt == nil ||
		events[0].ReminderAt.Hour() != 7 ||
		events[0].ReminderAt.Minute() != 30 {
		t.Fatal("invalid reminder")
	}

	ics := buildICS(events, from)

	if !strings.Contains(ics, "DTSTART:20261207T010000Z\r\n") ||
		!strings.Contains(ics, `SUMMARY:Tugas\, 1`) ||
		!strings.Contains(ics, "TRIGGER:-PT1800S") {
		t.Fatal(ics)
	}

	if !isReminderDue(
		events[0],
		events[0].StartAt.Add(-time.Minute),
	) || isReminderDue(
		events[0],
		events[0].StartAt.Add(-time.Hour),
	) {
		t.Fatal("reminder window")
	}
}

func TestCalendarAllDayAndOwnership(t *testing.T) {
	loc := time.FixedZone("Asia/Jakarta", 7*3600)
	day := time.Date(2026, 12, 9, 0, 0, 0, 0, loc)

	exam := Exam{
		ID:       "e",
		UserID:   "u",
		Course:   &Course{UserID: "u"},
		Title:    "Ujian",
		ExamDate: day,
	}

	event, ok := examCalendarEvent(exam, loc)

	if !ok || !event.AllDay || event.EndAt == nil {
		t.Fatal("all-day event incorrect")
	}

	ics := buildICS([]CalendarEvent{event}, day)

	if !strings.Contains(ics, "DTSTART;VALUE=DATE:20261209") ||
		!strings.Contains(ics, "DTEND;VALUE=DATE:20261210") {
		t.Fatal(ics)
	}

	exam.Course.UserID = "other"

	if _, ok := examCalendarEvent(exam, loc); ok {
		t.Fatal("cross-user course accepted")
	}

	for _, line := range strings.Split(
		foldICSLine(strings.Repeat("é", 90)),
		"\r\n",
	) {
		if len(line) > 75 {
			t.Fatal("ICS folding exceeds 75 octets")
		}
	}
}
