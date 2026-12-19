"use client";

import {
  calendarDateLabel,
  calendarDays,
  calendarEventLabels,
  calendarEventTime,
  calendarMonthLabel,
  calendarWeekdays,
  currentCalendarDate,
  shiftCalendarMonth,
  type CalendarResponse,
} from "@kampushub/contracts/calendar";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api, getRequestError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

const eventColors = {
  SCHEDULE: "bg-[#e3eee7] text-[#285d4c]",
  ASSIGNMENT: "bg-[#f8edcf] text-[#80642f]",
  EXAM: "bg-[#f7e0dd] text-[#a84c43]",
};

export default function CalendarPage() {
  const user = useAuthStore((state) => state.user);
  const timezone = user?.profile?.timezone ?? "Asia/Jakarta";

  const [month, setMonth] = useState(() =>
    currentCalendarDate(timezone).slice(0, 7),
  );

  const [selected, setSelected] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = useQuery({
    queryKey: ["calendar", user?.id, month],
    queryFn: async () =>
      (
        await api.get<CalendarResponse>("/calendar", {
          params: { month },
        })
      ).data,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const events = query.data?.events ?? [];
  const zone = query.data?.timezone ?? timezone;
  const today = currentCalendarDate(zone);

  const visible = selected
    ? events.filter((event) => event.date === selected)
    : events;

  function changeMonth(offset: number) {
    setMonth((value) => shiftCalendarMonth(value, offset));
    setSelected(null);
  }

  async function downloadICS() {
    setExporting(true);

    try {
      const { data } = await api.get<string>("/calendar", {
        params: { month, format: "ics" },
        responseType: "text",
      });

      const url = URL.createObjectURL(
        new Blob([data], {
          type: "text/calendar;charset=utf-8",
        }),
      );

      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download = `kampushub-${month}.ics`;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      toast.success("Kalender berhasil diekspor");
    } catch (error) {
      toast.error(getRequestError(error));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="grid gap-8">
      <PageHeader
        eyebrow="Agenda akademik"
        title="Kalender akademik"
        description="Lihat jadwal kuliah, deadline tugas, dan ujian dalam satu kalender."
        action={
          <Button
            onClick={downloadICS}
            disabled={exporting || query.isError || query.isPending}
          >
            <Download />
            {exporting ? "Mengekspor..." : "Export ICS"}
          </Button>
        }
      />

      <Card className="p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold capitalize">
            {calendarMonthLabel(month)}
          </h2>

          <div className="flex items-center gap-2">
            <Button
              size="icon"
              variant="outline"
              aria-label="Bulan sebelumnya"
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft />
            </Button>

            <Button
              variant="outline"
              onClick={() => {
                setMonth(today.slice(0, 7));
                setSelected(today);
              }}
            >
              Hari ini
            </Button>

            <Button
              size="icon"
              variant="outline"
              aria-label="Bulan berikutnya"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {calendarWeekdays.map((day) => (
            <div
              key={day}
              className="py-2 text-center text-xs font-bold text-[#68756e]"
            >
              {day}
            </div>
          ))}

          {calendarDays(month).map((date, index) => {
            const count = events.filter((event) => event.date === date).length;

            return date ? (
              <button
                key={date}
                type="button"
                aria-pressed={selected === date}
                aria-label={`${calendarDateLabel(date)}, ${count} kegiatan`}
                onClick={() =>
                  setSelected((value) => (value === date ? null : date))
                }
                className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border p-1 text-xs sm:min-h-20 sm:text-sm ${
                  selected === date
                    ? "border-[#173c34] bg-[#173c34] font-bold text-white"
                    : date === today
                      ? "border-[#3f7b67] bg-[#e3eee7] font-bold text-[#173c34]"
                      : "border-[#e1e7e0] bg-white text-[#26352e] hover:bg-[#f1f5f1]"
                }`}
              >
                <span>{Number(date.slice(-2))}</span>

                {count > 0 ? (
                  <span className="text-[10px] font-bold">{count} agenda</span>
                ) : null}
              </button>
            ) : (
              <div key={`empty-${index}`} />
            );
          })}
        </div>
      </Card>

      <Card className="grid gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold">
            {selected ? calendarDateLabel(selected) : "Agenda bulan ini"}
          </h2>

          {selected ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelected(null)}
            >
              Semua tanggal
            </Button>
          ) : null}
        </div>

        {query.isPending ? (
          <p className="text-sm text-[#68756e]">Memuat kalender...</p>
        ) : null}

        {query.isError ? (
          <div className="grid gap-3">
            <p className="text-sm text-[#a84c43]">
              {getRequestError(query.error)}
            </p>

            <Button variant="outline" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          </div>
        ) : null}

        {query.isSuccess && visible.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl bg-[#f3f5f0] p-4 text-sm text-[#68756e]">
            <CalendarDays className="size-5 shrink-0" />
            Tidak ada agenda pada periode ini.
          </div>
        ) : null}

        {visible.map((event) => (
          <div
            key={event.id}
            className="grid gap-2 rounded-xl border border-[#dce3dc] p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${eventColors[event.type]}`}
              >
                {calendarEventLabels[event.type]}
              </span>

              <span className="text-xs text-[#68756e]">
                {calendarDateLabel(event.date)} ·{" "}
                {calendarEventTime(event, zone)}
              </span>
            </div>

            <h3 className="break-words font-extrabold">{event.title}</h3>

            <p className="text-sm text-[#68756e]">
              {event.courseName}
              {event.room ? ` · ${event.room}` : ""}
              {event.status ? ` · ${event.status}` : ""}
            </p>
          </div>
        ))}
      </Card>

      <p className="text-xs text-[#68756e]">
        File ICS dapat diimpor melalui Google Calendar. Ekspor ini bukan
        sinkronisasi otomatis.
      </p>
    </div>
  );
}
