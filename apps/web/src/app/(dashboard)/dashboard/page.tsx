"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  Assignment,
  DashboardSummary,
  Exam,
  Schedule,
} from "@kampushub/contracts";
import {
  calendarDateLabel,
  calendarDays,
  calendarMonthLabel,
  calendarWeekdays,
  currentCalendarDate,
  type CalendarResponse,
} from "@kampushub/contracts/calendar";
import type { WorkspaceActivity } from "@kampushub/contracts/workspace";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  GraduationCap,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/components/loading-state";
import { PageHeader } from "@/components/page-header";
import { api, getRequestError } from "@/lib/api";
import { assignmentStatusLabels } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

interface DashboardData extends DashboardSummary {
  overdueCount: number;
  upcomingDays: number;
  timezone: string;
  groupActivity: (WorkspaceActivity & {
    groupId: string;
    groupName: string;
  })[];
  productivity: {
    totalAssignments: number;
    completedAssignments: number;
    completionPercentage: number;
  };
}

function dateTime(value: string, zone: string) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: zone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function ScheduleItem({ schedule }: { schedule: Schedule }) {
  return (
    <div className="flex gap-4 border-b border-app-border py-4 last:border-0">
      <div
        className="w-1 shrink-0 rounded-full"
        style={{
          backgroundColor: schedule.course?.color ?? "#4f806f",
        }}
      />

      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{schedule.course?.name}</p>

        <p className="mt-1 text-sm text-app-muted">
          {schedule.startTime}–{schedule.endTime}
          {schedule.room ? ` · ${schedule.room}` : ""}
        </p>
      </div>
    </div>
  );
}

function AssignmentItem({
  assignment,
  zone,
}: {
  assignment: Assignment;
  zone: string;
}) {
  return (
    <div className="flex flex-col justify-between gap-2 border-b border-app-border py-4 last:border-0 sm:flex-row sm:gap-4">
      <div className="min-w-0">
        <p className="truncate font-bold">{assignment.title}</p>

        <p className="mt-1 truncate text-sm text-app-muted">
          {assignment.course?.name}
        </p>
      </div>

      <div className="text-left sm:shrink-0 sm:text-right">
        <p className="text-xs font-bold text-app-danger">
          {dateTime(assignment.deadline, zone)}
        </p>

        <p className="mt-1 text-xs text-app-muted">
          {assignmentStatusLabels[assignment.status]}
        </p>
      </div>
    </div>
  );
}

function ExamItem({ exam, zone }: { exam: Exam; zone: string }) {
  const date = new Intl.DateTimeFormat("id-ID", {
    timeZone: zone,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(exam.examDate));

  return (
    <div className="flex gap-4 border-b border-app-border py-4 last:border-0">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#efe6d4] text-[#765d2d]">
        <GraduationCap className="size-5" />
      </div>

      <div className="min-w-0">
        <p className="truncate font-bold">{exam.title}</p>

        <p className="mt-1 text-sm text-app-muted">
          {exam.course?.name} · {date} · {exam.startTime ?? "Sepanjang hari"}
        </p>
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  href,
  linkLabel,
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
}) {
  return (
    <Card className="border-app-border bg-app-surface p-5 text-app-text sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">{title}</h2>

          {subtitle && (
            <p className="mt-1 text-sm text-app-muted">{subtitle}</p>
          )}
        </div>

        {href && (
          <Link
            href={href}
            className="inline-flex items-center gap-1 text-sm font-bold text-app-primary"
          >
            {linkLabel}
            <ArrowUpRight className="size-4" />
          </Link>
        )}
      </div>

      <div className="mt-3">{children}</div>
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-app-muted">{children}</p>;
}

function MiniCalendar({ zone, userId }: { zone: string; userId: string }) {
  const today = currentCalendarDate(zone);
  const month = today.slice(0, 7);

  const query = useQuery({
    queryKey: ["calendar", userId, month],
    queryFn: async () =>
      (
        await api.get<CalendarResponse>("/calendar", {
          params: { month },
        })
      ).data,
  });

  const events = new Set(query.data?.events.map((event) => event.date) ?? []);

  return (
    <Section
      title="Kalender mini"
      subtitle={calendarMonthLabel(month)}
      href="/calendar"
      linkLabel="Lihat kalender"
    >
      <div className="grid grid-cols-7 gap-1 text-center text-xs sm:gap-2">
        {calendarWeekdays.map((day) => (
          <span key={day} className="py-2 font-bold text-app-muted">
            {day}
          </span>
        ))}

        {calendarDays(month).map((date, index) =>
          date ? (
            <Link
              href="/calendar"
              key={date}
              aria-label={`${calendarDateLabel(date)}${
                events.has(date) ? ", ada agenda" : ""
              }`}
              className={`relative flex min-h-9 items-center justify-center rounded-xl font-semibold ${
                date === today
                  ? "bg-[#173c34] text-white"
                  : "bg-app-surface-muted text-app-text"
              }`}
            >
              {Number(date.slice(-2))}

              {events.has(date) && (
                <span
                  className={`absolute bottom-1 size-1 rounded-full ${
                    date === today ? "bg-white" : "bg-[#a84c43]"
                  }`}
                />
              )}
            </Link>
          ) : (
            <span key={`empty-${index}`} aria-hidden="true" />
          ),
        )}
      </div>

      <p className="mt-3 text-xs text-app-muted">
        {query.isError
          ? "Agenda gagal dimuat."
          : query.isPending
            ? "Memuat agenda..."
            : "Titik menandai jadwal kuliah, deadline tugas, atau ujian."}
      </p>
    </Section>
  );
}

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);

  const query = useQuery({
    queryKey: ["dashboard", user?.id],
    queryFn: async () => (await api.get<DashboardData>("/dashboard")).data,
    enabled: Boolean(user),
    refetchOnWindowFocus: true,
    refetchInterval: 10000,
  });

  if (query.isPending && !query.data) {
    return <LoadingState />;
  }

  if (query.isError || !query.data) {
    return (
      <Card className="p-8">
        <p>{getRequestError(query.error)}</p>

        <button
          type="button"
          className="mt-3 font-bold text-app-primary"
          onClick={() => void query.refetch()}
        >
          Coba lagi
        </button>
      </Card>
    );
  }

  const data = query.data;
  const zone = data.timezone;

  const metrics = [
    {
      icon: Clock3,
      value: data.todaySchedules.length,
      label: "Jadwal perkuliahan",
      hint: "Hari ini",
      color: "bg-[#deebe5] text-[#286553]",
    },
    {
      icon: AlertTriangle,
      value: data.overdueCount,
      label: "Tugas terlambat",
      hint: "Perlu aksi",
      color: "bg-[#f8e5df] text-[#a85247]",
    },
    {
      icon: CheckCircle2,
      value:
        data.attendance.total > data.attendance.cancelled
          ? `${data.attendance.percentage}%`
          : "—",
      label: "Tingkat kehadiran",
      hint: "Semester",
      color: "bg-[#efe7d5] text-[#80642f]",
    },
    {
      icon: GraduationCap,
      value: data.gpa.totalCredits > 0 ? data.gpa.gpa.toFixed(2) : "—",
      label: "IP semester",
      hint: "Estimasi",
      color: "bg-[#deebe5] text-[#286553]",
    },
    {
      icon: GraduationCap,
      value:
        data.gpa.cumulativeCredits > 0
          ? data.gpa.cumulativeGpa.toFixed(2)
          : "—",
      label: "IPK kumulatif",
      hint: "Estimasi",
      color: "bg-[#deebe5] text-[#286553]",
    },
  ];

  return (
    <div className="grid min-w-0 gap-8">
      <PageHeader
        eyebrow={data.activeSemester?.name ?? "Belum ada semester aktif"}
        title="Ringkasan akademik"
        description="Prioritas hari ini, kondisi tugas, kehadiran, dan perkembangan nilai Anda."
      />

      {!data.activeSemester && (
        <Card className="p-5">
          <p className="font-bold">
            Mulai dengan menambahkan atau mengaktifkan semester.
          </p>

          <Link
            href="/semesters"
            className="mt-2 inline-block text-sm font-bold text-app-primary"
          >
            Kelola semester
          </Link>
        </Card>
      )}

      <section className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 2xl:grid-cols-5">
        {metrics.map(({ icon: Icon, value, label, hint, color }) => (
          <Card
            key={label}
            className="border-app-border bg-app-surface p-4 text-app-text sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`grid size-10 place-items-center rounded-2xl ${color}`}
              >
                <Icon className="size-5" />
              </span>

              <span className="text-xs font-bold text-app-muted">{hint}</span>
            </div>

            <p className="mt-5 text-3xl font-extrabold tracking-tight">
              {value}
            </p>

            <p className="mt-1 text-sm text-app-muted">{label}</p>
          </Card>
        ))}
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Section
          title="Jadwal hari ini"
          subtitle={calendarDateLabel(currentCalendarDate(zone))}
          href="/schedules"
          linkLabel="Semua jadwal"
        >
          {data.todaySchedules.length ? (
            data.todaySchedules.map((schedule) => (
              <ScheduleItem key={schedule.id} schedule={schedule} />
            ))
          ) : (
            <Empty>Tidak ada jadwal kuliah hari ini.</Empty>
          )}
        </Section>

        <Section title="Produktivitas tugas" subtitle="Semester aktif">
          <p className="text-2xl font-extrabold text-app-primary">
            {data.productivity.completionPercentage}%
          </p>

          <div className="mt-4 h-3 overflow-hidden rounded-full bg-app-surface-muted">
            <div
              className="h-full rounded-full bg-[#3f7b67]"
              style={{
                width: `${data.productivity.completionPercentage}%`,
              }}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-app-surface-muted p-4">
              <p className="text-2xl font-extrabold">
                {data.productivity.completedAssignments}
              </p>

              <p className="mt-1 text-xs text-app-muted">Selesai/dikumpulkan</p>
            </div>

            <div className="rounded-2xl bg-app-surface-muted p-4">
              <p className="text-2xl font-extrabold">
                {data.productivity.totalAssignments}
              </p>

              <p className="mt-1 text-xs text-app-muted">Total tugas</p>
            </div>
          </div>
        </Section>
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-2">
        <Section
          title="Deadline terdekat"
          subtitle={`Maksimal ${data.upcomingDays} hari ke depan`}
          href="/assignments"
          linkLabel="Semua tugas"
        >
          {data.upcomingAssignments.length ? (
            data.upcomingAssignments.map((assignment) => (
              <AssignmentItem
                key={assignment.id}
                assignment={assignment}
                zone={zone}
              />
            ))
          ) : (
            <Empty>Tidak ada deadline dalam waktu dekat.</Empty>
          )}
        </Section>

        <Section
          title="Ujian mendatang"
          subtitle={`Maksimal ${data.upcomingDays} hari ke depan`}
          href="/exams"
          linkLabel="Semua ujian"
        >
          {data.upcomingExams.length ? (
            data.upcomingExams.map((exam) => (
              <ExamItem key={exam.id} exam={exam} zone={zone} />
            ))
          ) : (
            <Empty>Belum ada ujian dalam waktu dekat.</Empty>
          )}
        </Section>
      </section>

      {data.overdueAssignments.length > 0 && (
        <Section
          title="Tugas perlu segera ditangani"
          href="/assignments"
          linkLabel="Semua tugas"
        >
          {data.overdueAssignments.map((assignment) => (
            <AssignmentItem
              key={assignment.id}
              assignment={assignment}
              zone={zone}
            />
          ))}
        </Section>
      )}

      {user && <MiniCalendar zone={zone} userId={user.id} />}

      <section className="grid gap-5 xl:grid-cols-2">
        <Section
          title="Notifikasi terbaru"
          href="/notifications"
          linkLabel="Semua notifikasi"
        >
          {data.notifications.length ? (
            data.notifications.map((item) => (
              <div
                key={item.id}
                className="border-b border-app-border py-3 last:border-0"
              >
                <p className="break-words font-bold">{item.title}</p>

                <p className="mt-1 break-words text-sm text-app-muted">
                  {item.message}
                </p>

                <p className="mt-1 text-xs text-app-muted">
                  {dateTime(item.createdAt, zone)}
                </p>
              </div>
            ))
          ) : (
            <Empty>Tidak ada notifikasi belum dibaca.</Empty>
          )}
        </Section>

        <Section
          title="Aktivitas kelompok terbaru"
          href="/workspace"
          linkLabel="Buka workspace"
        >
          {data.groupActivity.length ? (
            data.groupActivity.map((item) => (
              <div
                key={item.id}
                className="border-b border-app-border py-3 last:border-0"
              >
                <p className="break-words font-bold">{item.groupName}</p>

                <p className="mt-1 break-words text-sm text-app-muted">
                  {item.name} — {item.action}
                </p>

                <p className="mt-1 text-xs text-app-muted">
                  {dateTime(item.createdAt, zone)}
                </p>
              </div>
            ))
          ) : (
            <Empty>Belum ada aktivitas kelompok.</Empty>
          )}
        </Section>
      </section>
    </div>
  );
}
