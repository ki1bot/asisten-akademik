import type { Course } from "@kampushub/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Card } from "@/components/ui/card";
import { AppButton } from "@/components/ui/app-button";
import { AppInput } from "@/components/ui/app-input";
import { colors } from "@/constants/app-theme";
import { api, getRequestError } from "@/lib/api";

type Action = "assignments" | "attendances" | "schedules" | "exams";

const actions: {
  value: Action;
  label: string;
}[] = [
  { value: "assignments", label: "Tambah tugas" },
  { value: "attendances", label: "Catat presensi" },
  { value: "schedules", label: "Tambah jadwal" },
  { value: "exams", label: "Tambah ujian" },
];

const attendanceOptions = [
  ["PRESENT", "Hadir"],
  ["PERMITTED", "Izin"],
  ["SICK", "Sakit"],
  ["ABSENT", "Alpa"],
  ["CANCELLED", "Dibatalkan"],
  ["REPLACEMENT", "Pengganti"],
];

const examOptions = [
  ["MIDTERM", "UTS"],
  ["FINAL", "UAS"],
  ["QUIZ", "Kuis"],
  ["PRACTICUM", "Praktikum"],
  ["PRESENTATION", "Presentasi"],
  ["THESIS_DEFENSE", "Sidang"],
];

const lectureOptions = [
  ["OFFLINE", "Offline"],
  ["ONLINE", "Online"],
  ["HYBRID", "Hybrid"],
];

const priorities = [
  ["LOW", "Rendah"],
  ["MEDIUM", "Sedang"],
  ["HIGH", "Tinggi"],
  ["URGENT", "Mendesak"],
];

const days = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
].map((label, index) => [String(index + 1), label]);

function localDate() {
  const date = new Date();

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(date.getDate()).padStart(2, "0")}`;
}

function toISO(date: string, time: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  ) {
    throw new Error("Format tanggal atau jam tidak valid");
  }

  const value = new Date(`${date}T${time}:00`);

  const actual = `${value.getFullYear()}-${String(
    value.getMonth() + 1,
  ).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

  if (!Number.isFinite(value.getTime()) || actual !== date) {
    throw new Error("Tanggal tidak valid");
  }

  return value.toISOString();
}

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[][];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>

      <View style={styles.row}>
        {options.map(([key, title]) => (
          <AppButton
            key={key}
            title={title}
            size="small"
            variant={value === key ? "primary" : "outline"}
            onPress={() => onChange(key)}
          />
        ))}
      </View>
    </View>
  );
}

export function AcademicQuickActions({ courses }: { courses: Course[] }) {
  const client = useQueryClient();

  const [action, setAction] = useState<Action | null>(null);

  const [course, setCourse] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(localDate);
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("10:00");
  const [day, setDay] = useState("1");
  const [status, setStatus] = useState("PRESENT");
  const [exam, setExam] = useState("MIDTERM");
  const [lecture, setLecture] = useState("OFFLINE");
  const [priority, setPriority] = useState("MEDIUM");
  const [notes, setNotes] = useState("");
  const [room, setRoom] = useState("");
  const [url, setUrl] = useState("");

  const courseId = courses.some((item) => item.id === course)
    ? course
    : (courses[0]?.id ?? "");

  const mutation = useMutation({
    mutationFn: async () => {
      if (!action || !courseId) {
        throw new Error("Pilih mata kuliah");
      }

      let payload: Record<string, unknown> = {
        courseId,
      };

      if (action === "assignments") {
        payload = {
          ...payload,
          title: title.trim(),
          deadline: toISO(date, start),
          priority,
          status: "TODO",
          description: notes.trim() || null,
        };
      }

      if (action === "attendances") {
        payload = {
          ...payload,
          meetingDate: toISO(date, "12:00"),
          status,
          notes: notes.trim() || null,
        };
      }

      if (action === "schedules") {
        payload = {
          ...payload,
          dayOfWeek: Number(day),
          startTime: start,
          endTime: end,
          room: room.trim() || null,
          lectureType: lecture,
          onlineUrl: url.trim() || null,
        };
      }

      if (action === "exams") {
        payload = {
          ...payload,
          title: title.trim(),
          type: exam,
          examDate: toISO(date, "12:00"),
          startTime: start,
          endTime: end,
          room: room.trim() || null,
          topics: notes.trim() || null,
        };
      }

      return api.post(`/${action}`, payload);
    },

    onSuccess: () => {
      const keys = [
        "mobile-dashboard",
        "mobile-assignments",
        "mobile-schedules",
        "mobile-exams",
        "mobile-attendance-summary",
      ];

      keys.forEach((key) => {
        void client.invalidateQueries({
          queryKey: [key],
        });
      });

      setAction(null);
      setTitle("");
      setNotes("");
      setRoom("");
      setUrl("");

      Alert.alert("Berhasil", "Data akademik berhasil disimpan");
    },

    onError: (error) => {
      Alert.alert("Gagal menyimpan", getRequestError(error));
    },
  });

  return (
    <Card style={styles.group}>
      <Text style={styles.heading}>Tindakan cepat</Text>

      {!courses.length && (
        <Text style={styles.label}>
          Buat mata kuliah terlebih dahulu melalui website.
        </Text>
      )}

      <View style={styles.row}>
        {actions.map((item) => (
          <AppButton
            key={item.value}
            title={item.label}
            size="small"
            variant={action === item.value ? "primary" : "outline"}
            disabled={!courses.length || mutation.isPending}
            onPress={() => {
              setAction(item.value);
              setTitle("");
              setNotes("");
              setRoom("");
              setUrl("");
              setDate(localDate());

              setStart(item.value === "assignments" ? "23:59" : "08:00");

              setEnd("10:00");
            }}
          />
        ))}
      </View>

      {action && (
        <View style={styles.group}>
          <Choice
            label="Mata kuliah"
            options={courses.map((item) => [
              item.id,
              `${item.code} · ${item.name}`,
            ])}
            value={courseId}
            onChange={setCourse}
          />

          {(action === "assignments" || action === "exams") && (
            <AppInput label="Judul" value={title} onChangeText={setTitle} />
          )}

          {action !== "schedules" && (
            <AppInput
              label="Tanggal (YYYY-MM-DD)"
              value={date}
              onChangeText={setDate}
            />
          )}

          {action !== "attendances" && (
            <AppInput
              label={
                action === "assignments"
                  ? "Jam deadline (HH:mm)"
                  : "Jam mulai (HH:mm)"
              }
              value={start}
              onChangeText={setStart}
            />
          )}

          {(action === "schedules" || action === "exams") && (
            <>
              <AppInput
                label="Jam selesai (HH:mm)"
                value={end}
                onChangeText={setEnd}
              />

              <AppInput label="Ruangan" value={room} onChangeText={setRoom} />
            </>
          )}

          {action === "schedules" && (
            <>
              <Choice
                label="Hari"
                options={days}
                value={day}
                onChange={setDay}
              />

              <Choice
                label="Jenis kelas"
                options={lectureOptions}
                value={lecture}
                onChange={setLecture}
              />

              <AppInput
                label="Link kelas online"
                value={url}
                onChangeText={setUrl}
                autoCapitalize="none"
              />
            </>
          )}

          {action === "assignments" && (
            <Choice
              label="Prioritas"
              options={priorities}
              value={priority}
              onChange={setPriority}
            />
          )}

          {action === "attendances" && (
            <Choice
              label="Status"
              options={attendanceOptions}
              value={status}
              onChange={setStatus}
            />
          )}

          {action === "exams" && (
            <Choice
              label="Jenis ujian"
              options={examOptions}
              value={exam}
              onChange={setExam}
            />
          )}

          {action !== "schedules" && (
            <AppInput
              label={action === "exams" ? "Materi ujian" : "Catatan"}
              value={notes}
              onChangeText={setNotes}
              multiline
            />
          )}

          <AppButton
            title="Simpan"
            loading={mutation.isPending}
            onPress={() => mutation.mutate()}
          />

          <AppButton
            title="Batal"
            variant="ghost"
            disabled={mutation.isPending}
            onPress={() => setAction(null)}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  heading: {
    fontSize: 19,
    color: colors.text,
    fontWeight: "900",
  },
  label: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: "700",
  },
});
