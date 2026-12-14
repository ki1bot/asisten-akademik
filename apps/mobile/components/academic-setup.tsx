import type { Semester } from "@kampushub/contracts";
import { courseSchema, semesterSchema } from "@kampushub/validation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ZodError } from "zod";
import { StyleSheet, Text, View } from "react-native";
import { AppButton } from "@/components/ui/app-button";
import { AppInput } from "@/components/ui/app-input";
import { Card } from "@/components/ui/card";
import { colors } from "@/constants/app-theme";
import { api, getRequestError } from "@/lib/api";

export function AcademicSetup({
  activeSemester,
}: {
  activeSemester: Semester | null;
}) {
  const client = useQueryClient();

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [type, setType] = useState<"ODD" | "EVEN">("ODD");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [code, setCode] = useState("");
  const [credits, setCredits] = useState("3");
  const [lecturer, setLecturer] = useState("");
  const [room, setRoom] = useState("");
  const [color, setColor] = useState(colors.success);
  const [notes, setNotes] = useState("");

  const semesters = useQuery({
    queryKey: ["mobile-semesters"],
    enabled: !activeSemester,
    queryFn: async () => (await api.get<Semester[]>("/semesters")).data,
  });

  const save = useMutation({
    mutationFn: async () => {
      if (activeSemester) {
        const payload = courseSchema.parse({
          semesterId: activeSemester.id,
          code: code.trim(),
          name: name.trim(),
          credits: Number(credits),
          lecturer: lecturer.trim() || null,
          room: room.trim() || null,
          color: color.trim(),
          notes: notes.trim() || null,
        });

        return api.post("/courses", payload);
      }

      const payload = semesterSchema.parse({
        name: name.trim(),
        academicYear: year.trim(),
        type,
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        isActive: true,
      });

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(payload.startDate) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(payload.endDate) ||
        payload.startDate >= payload.endDate
      ) {
        throw new Error(
          "Gunakan format YYYY-MM-DD. Tanggal selesai harus setelah tanggal mulai.",
        );
      }

      return api.post("/semesters", payload);
    },

    onSuccess: () => {
      setOpen(false);
      setName("");
      setCode("");
      setLecturer("");
      setRoom("");
      setNotes("");
      refresh();
    },
  });

  const activate = useMutation({
    mutationFn: (id: string) =>
      api.patch(`/semesters/${id}`, {
        isActive: true,
      }),

    onSuccess: refresh,
  });

  function refresh() {
    for (const key of [
      "mobile-dashboard",
      "mobile-semesters",
      "mobile-courses",
      "mobile-gpa",
      "mobile-attendance-summary",
      "mobile-schedules",
      "mobile-exams",
      "mobile-assignments",
    ]) {
      void client.invalidateQueries({
        queryKey: [key],
      });
    }
  }

  const busy = save.isPending || activate.isPending;
  const error = save.error ?? activate.error;

  return (
    <Card style={styles.group}>
      <Text style={styles.title}>
        {activeSemester ? "Mata kuliah" : "Semester"}
      </Text>

      <Text style={styles.description}>
        {activeSemester
          ? "Tambahkan mata kuliah untuk mulai mencatat kegiatan akademik."
          : "Aktifkan semester yang sudah tersedia atau buat semester baru."}
      </Text>

      {!activeSemester &&
        semesters.isSuccess &&
        semesters.data.map((item) => (
          <AppButton
            key={item.id}
            title={`Aktifkan ${item.name} · ${item.academicYear}`}
            variant="outline"
            disabled={busy}
            onPress={() => activate.mutate(item.id)}
          />
        ))}

      {!activeSemester && semesters.isError && (
        <AppButton
          title="Muat ulang semester"
          variant="outline"
          onPress={() => {
            void semesters.refetch();
          }}
        />
      )}

      {!open ? (
        <AppButton
          title={activeSemester ? "Tambah mata kuliah" : "Buat semester"}
          disabled={busy}
          onPress={() => {
            save.reset();
            activate.reset();
            setOpen(true);
          }}
        />
      ) : (
        <>
          <AppInput
            label={activeSemester ? "Nama mata kuliah" : "Nama semester"}
            value={name}
            onChangeText={setName}
            editable={!busy}
          />

          {activeSemester ? (
            <>
              <AppInput
                label="Kode mata kuliah"
                value={code}
                onChangeText={setCode}
                editable={!busy}
              />

              <AppInput
                label="SKS"
                value={credits}
                onChangeText={setCredits}
                keyboardType="number-pad"
                editable={!busy}
              />

              <AppInput
                label="Dosen"
                value={lecturer}
                onChangeText={setLecturer}
                editable={!busy}
              />

              <AppInput
                label="Ruangan"
                value={room}
                onChangeText={setRoom}
                editable={!busy}
              />

              <AppInput
                label="Warna (HEX)"
                value={color}
                onChangeText={setColor}
                autoCapitalize="characters"
                editable={!busy}
              />

              <AppInput
                label="Catatan"
                value={notes}
                onChangeText={setNotes}
                multiline
                editable={!busy}
              />
            </>
          ) : (
            <>
              <AppInput
                label="Tahun akademik (2026/2027)"
                value={year}
                onChangeText={setYear}
                editable={!busy}
              />

              <View style={styles.row}>
                <AppButton
                  title="Ganjil"
                  variant={type === "ODD" ? "primary" : "outline"}
                  disabled={busy}
                  onPress={() => setType("ODD")}
                  style={styles.flex}
                />

                <AppButton
                  title="Genap"
                  variant={type === "EVEN" ? "primary" : "outline"}
                  disabled={busy}
                  onPress={() => setType("EVEN")}
                  style={styles.flex}
                />
              </View>

              <AppInput
                label="Tanggal mulai (YYYY-MM-DD)"
                value={startDate}
                onChangeText={setStartDate}
                editable={!busy}
              />

              <AppInput
                label="Tanggal selesai (YYYY-MM-DD)"
                value={endDate}
                onChangeText={setEndDate}
                editable={!busy}
              />
            </>
          )}

          <AppButton
            title="Simpan"
            loading={save.isPending}
            disabled={busy}
            onPress={() => save.mutate()}
          />

          <AppButton
            title="Batal"
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setOpen(false);
              save.reset();
            }}
          />
        </>
      )}

      {error && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error instanceof ZodError
            ? (error.issues[0]?.message ?? "Data tidak valid")
            : getRequestError(error)}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: 12,
  },
  title: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "900",
  },
  description: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  flex: {
    flex: 1,
    minWidth: 0,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
  },
});
