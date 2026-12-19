export type CalendarEventType = "SCHEDULE" | "ASSIGNMENT" | "EXAM";

export interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  title: string;
  courseName: string;
  date: string;
  startAt: string;
  endAt: string | null;
  allDay: boolean;
  room: string;
  status?: string;
  reminderAt: string | null;
}

export interface CalendarResponse {
  month: string;
  timezone: string;
  events: CalendarEvent[];
}

export const calendarEventLabels: Record<CalendarEventType, string> = {
  SCHEDULE: "Kuliah",
  ASSIGNMENT: "Deadline tugas",
  EXAM: "Ujian",
};

export const calendarWeekdays = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min",
];

export function currentCalendarDate(timezone: string): string {
  const date = new Date();

  const options: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  };

  let parts: Intl.DateTimeFormatPart[];

  try {
    parts = new Intl.DateTimeFormat("en-CA", options).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat("en-CA", {
      ...options,
      timeZone: "Asia/Jakarta",
    }).formatToParts(date);
  }

  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function shiftCalendarMonth(month: string, offset: number): string {
  const [year, number] = month.split("-").map(Number);

  return new Date(Date.UTC(year, number - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
}

export function calendarMonthLabel(month: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

export function calendarDateLabel(date: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function calendarDays(month: string): (string | null)[] {
  const [year, number] = month.split("-").map(Number);

  const first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();

  const days: (string | null)[] = Array.from({ length: offset }, () => null);

  for (let day = 1; day <= count; day++) {
    days.push(`${month}-${String(day).padStart(2, "0")}`);
  }

  while (days.length % 7 !== 0) {
    days.push(null);
  }

  return days;
}

export function calendarEventTime(
  event: CalendarEvent,
  timezone: string,
): string {
  if (event.allDay) {
    return "Sepanjang hari";
  }

  const formatter = new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const start = formatter.format(new Date(event.startAt));

  return event.endAt
    ? `${start}–${formatter.format(new Date(event.endAt))}`
    : start;
}
