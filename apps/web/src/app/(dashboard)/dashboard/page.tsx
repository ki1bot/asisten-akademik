"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  Assignment,
  DashboardSummary,
  Exam,
  Schedule,
} from "@kampushub/contracts";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  GraduationCap,
} from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/components/loading-state";
import { PageHeader } from "@/components/page-header";
import { api } from "@/lib/api";
import {
  assignmentStatusLabels,
  dayLabels,
  formatDateTime,
} from "@/lib/format";

interface DashboardData extends DashboardSummary {
  productivity: {
    totalAssignments: number;
    completedAssignments: number;
    completionPercentage: number;
  };
}

function ScheduleItem({ schedule }: { schedule: Schedule }) {
  return (
    <div className="flex gap-4 border-b border-[#edf0eb] py-4 last:border-0">
      <div
        className="w-1 shrink-0 rounded-full"
        style={{
          backgroundColor: schedule.course?.color ?? "#4f806f",
        }}
      />

      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-[#293830]">
          {schedule.course?.name}
        </p>

        <p className="mt-1 text-sm text-[#737e77]">
          {schedule.startTime}–{schedule.endTime}
          {schedule.room ? ` · ${schedule.room}` : ""}
        </p>
      </div>
    </div>
  );
}

function AssignmentItem({ assignment }: { assignment: Assignment }) {
  return (
    <div className="flex flex-col items-start justify-between gap-2 border-b border-[#edf0eb] py-4 last:border-0 sm:flex-row sm:gap-4">
      <div className="min-w-0">
        <p className="truncate font-bold text-[#293830]">{assignment.title}</p>

        <p className="mt-1 truncate text-sm text-[#737e77]">
          {assignment.course?.name}
        </p>
      </div>

      <div className="max-w-full text-left sm:shrink-0 sm:text-right">
        <p className="text-xs font-bold text-[#9d4d43]">
          {formatDateTime(assignment.deadline)}
        </p>

        <p className="mt-1 text-[11px] text-[#88918c]">
          {assignmentStatusLabels[assignment.status]}
        </p>
      </div>
    </div>
  );
}

function ExamItem({ exam }: { exam: Exam }) {
  return (
    <div className="flex gap-4 border-b border-[#edf0eb] py-4 last:border-0">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#efe6d4] text-[#765d2d]">
        <GraduationCap className="size-5" />
      </div>

      <div className="min-w-0">
        <p className="truncate font-bold text-[#293830]">{exam.title}</p>

        <p className="mt-1 text-sm text-[#737e77]">
          {exam.course?.name} · {formatDateTime(exam.examDate)}
        </p>
      </div>
    </div>
  );
}

function MiniCalendar({ data }: { data: DashboardData }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7;

  const days = new Date(year, month + 1, 0).getDate();

  const dates = [
    ...data.upcomingAssignments.map((item) => item.deadline),
    ...data.upcomingExams.map((item) => item.examDate),
  ];

  const eventDays = new Set(
    dates
      .map((value) => new Date(value))
      .filter(
        (date) => date.getFullYear() === year && date.getMonth() === month,
      )
      .map((date) => date.getDate()),
  );

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">Kalender mini</h2>

          <p className="mt-1 text-sm text-[#7a857f]">
            {now.toLocaleDateString("id-ID", {
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>

        <Link
          href="/schedules"
          className="inline-flex items-center gap-1 text-sm font-bold text-[#34705d]"
        >
          Lihat jadwal
          <ArrowUpRight className="size-4" />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs sm:gap-2">
        {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((day) => (
          <span key={day} className="py-2 font-bold text-[#849089]">
            {day}
          </span>
        ))}

        {Array.from({ length: firstDay }, (_, index) => (
          <span key={`empty-${index}`} aria-hidden="true" />
        ))}

        {Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const today = day === now.getDate();
          const event = eventDays.has(day);

          return (
            <div
              key={day}
              aria-label={`${day}${today ? ", hari ini" : ""}${event ? ", ada deadline atau ujian" : ""}`}
              className={`relative flex min-h-9 items-center justify-center rounded-xl font-semibold ${
                today
                  ? "bg-[#173c34] text-white"
                  : "bg-[#f1f3ee] text-[#293830]"
              }`}
            >
              {day}

              {event && (
                <span
                  className={`absolute bottom-1 size-1 rounded-full ${
                    today ? "bg-white" : "bg-[#a84c43]"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-[#7a857f]">
        Titik menandai deadline atau ujian yang tersedia pada ringkasan.
      </p>
    </Card>
  );
}

export default function DashboardPage() {
  const query = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const response = await api.get<DashboardData>("/dashboard");

      return response.data;
    },
  });

  if (query.isLoading) {
    return <LoadingState />;
  }

  if (!query.data) {
    return (
      <Card className="p-8">
        Dashboard gagal dimuat. Pastikan backend dan database sedang berjalan.
      </Card>
    );
  }

  const data = query.data;

  return (
    <div className="grid min-w-0 gap-8">
      <PageHeader
        eyebrow={data.activeSemester?.name ?? "Belum ada semester aktif"}
        title="Ringkasan akademik"
        description="Prioritas hari ini, kondisi tugas, kehadiran, dan perkembangan nilai Anda."
      />

      <section className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 2xl:grid-cols-4">
        <Card className="p-4 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="grid size-10 place-items-center rounded-2xl bg-[#deebe5] text-[#286553]">
              <Clock3 className="size-5" />
            </span>

            <span className="text-xs font-bold text-[#849089]">Hari ini</span>
          </div>

          <p className="mt-5 text-3xl font-extrabold tracking-[-0.05em]">
            {data.todaySchedules.length}
          </p>

          <p className="mt-1 text-sm text-[#737e77]">Jadwal perkuliahan</p>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="grid size-10 place-items-center rounded-2xl bg-[#f8e5df] text-[#a85247]">
              <AlertTriangle className="size-5" />
            </span>

            <span className="text-xs font-bold text-[#849089]">Perlu aksi</span>
          </div>

          <p className="mt-5 text-3xl font-extrabold tracking-[-0.05em]">
            {data.overdueAssignments.length}
          </p>

          <p className="mt-1 text-sm text-[#737e77]">Tugas terlambat</p>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="grid size-10 place-items-center rounded-2xl bg-[#efe7d5] text-[#80642f]">
              <CheckCircle2 className="size-5" />
            </span>

            <span className="text-xs font-bold text-[#849089]">Semester</span>
          </div>

          <p className="mt-5 text-3xl font-extrabold tracking-[-0.05em]">
            {data.attendance.percentage}%
          </p>

          <p className="mt-1 text-sm text-[#737e77]">Tingkat kehadiran</p>
        </Card>

        <Card className="bg-[#173c34] p-4 text-white sm:p-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="grid size-10 place-items-center rounded-2xl bg-white/10 text-[#d8eee6]">
              <GraduationCap className="size-5" />
            </span>

            <span className="text-xs font-bold text-[#acc6bd]">
              {data.gpa.semesterName ?? "Semester aktif"}
            </span>
          </div>

          <p className="mt-5 text-3xl font-extrabold tracking-[-0.05em]">
            {data.gpa.gpa.toFixed(2)}
          </p>

          <p className="mt-1 text-sm text-[#acc6bd]">Indeks prestasi</p>
        </Card>
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card className="p-5 sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[#26352e]">
                Jadwal hari ini
              </h2>

              <p className="mt-1 text-sm text-[#7a857f]">
                {dayLabels[new Date().getDay() || 7]}
              </p>
            </div>

            <Link
              href="/schedules"
              className="inline-flex items-center gap-1 text-sm font-bold text-[#34705d]"
            >
              Semua jadwal
              <ArrowUpRight className="size-4" />
            </Link>
          </div>

          <div className="mt-3">
            {data.todaySchedules.length ? (
              data.todaySchedules.map((schedule) => (
                <ScheduleItem key={schedule.id} schedule={schedule} />
              ))
            ) : (
              <p className="py-12 text-center text-sm text-[#8a948f]">
                Tidak ada jadwal kuliah hari ini.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[#26352e]">
                Produktivitas tugas
              </h2>

              <p className="mt-1 text-sm text-[#7a857f]">
                Penyelesaian pada semester aktif
              </p>
            </div>

            <span className="text-2xl font-extrabold text-[#2d6553]">
              {data.productivity.completionPercentage}%
            </span>
          </div>

          <div className="mt-8 h-3 overflow-hidden rounded-full bg-[#e9ede7]">
            <div
              className="h-full rounded-full bg-[#3f7b67] transition-all"
              style={{
                width: `${data.productivity.completionPercentage}%`,
              }}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#f1f3ee] p-4">
              <p className="text-2xl font-extrabold">
                {data.productivity.completedAssignments}
              </p>

              <p className="mt-1 text-xs font-semibold text-[#7c8781]">
                Sudah selesai
              </p>
            </div>

            <div className="rounded-2xl bg-[#f1f3ee] p-4">
              <p className="text-2xl font-extrabold">
                {data.productivity.totalAssignments}
              </p>

              <p className="mt-1 text-xs font-semibold text-[#7c8781]">
                Total tugas
              </p>
            </div>
          </div>
        </Card>
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Deadline terdekat</h2>

              <p className="mt-1 text-sm text-[#7a857f]">
                Maksimal 14 hari ke depan
              </p>
            </div>

            <CalendarClock className="size-5 text-[#4a7867]" />
          </div>

          <div className="mt-3">
            {data.upcomingAssignments.length ? (
              data.upcomingAssignments.map((assignment) => (
                <AssignmentItem key={assignment.id} assignment={assignment} />
              ))
            ) : (
              <p className="py-12 text-center text-sm text-[#8a948f]">
                Tidak ada deadline dalam waktu dekat.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Ujian mendatang</h2>

              <p className="mt-1 text-sm text-[#7a857f]">
                Persiapkan materi sebelum hari ujian
              </p>
            </div>

            <GraduationCap className="size-5 text-[#82652f]" />
          </div>

          <div className="mt-3">
            {data.upcomingExams.length ? (
              data.upcomingExams.map((exam) => (
                <ExamItem key={exam.id} exam={exam} />
              ))
            ) : (
              <p className="py-12 text-center text-sm text-[#8a948f]">
                Belum ada ujian dalam waktu dekat.
              </p>
            )}
          </div>
        </Card>
      </section>

      <MiniCalendar data={data} />
    </div>
  );
}
