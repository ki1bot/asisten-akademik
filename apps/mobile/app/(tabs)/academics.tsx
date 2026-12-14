import {
  buildGradePayload,
  calculateRequiredScore,
  requiredScoreLabel,
  type AttendanceSummary,
  type Course,
  type GpaSummary,
  type Grade,
  type GradeComponentDraft,
  type GradeScaleItem,
  type Semester,
} from "@kampushub/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Screen } from "@/components/screen";
import { Card } from "@/components/ui/card";
import { AppButton } from "@/components/ui/app-button";
import { AppInput } from "@/components/ui/app-input";
import { AcademicQuickActions } from "@/components/academic-quick-actions";
import { colors } from "@/constants/app-theme";
import { api, getRequestError } from "@/lib/api";
import { formatDate } from "@/lib/format";

const newComponent = (): GradeComponentDraft => ({
  name: "",
  score: "",
  weight: "",
});

export default function AcademicsScreen() {
  const client = useQueryClient();

  const [semesterId, setSemesterId] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Grade | null>(null);
  const [courseId, setCourseId] = useState("");
  const [mode, setMode] = useState<"final" | "components">("final");
  const [score, setScore] = useState("");
  const [components, setComponents] = useState<GradeComponentDraft[]>([
    newComponent(),
  ]);

  const [average, setAverage] = useState("80");
  const [completedWeight, setCompletedWeight] = useState("60");
  const [target, setTarget] = useState("85");

  const semesters = useQuery({
    queryKey: ["mobile-semesters"],
    queryFn: async () => (await api.get<Semester[]>("/semesters")).data,
  });

  const courses = useQuery({
    queryKey: ["mobile-courses"],
    queryFn: async () => (await api.get<Course[]>("/courses")).data,
  });

  const attendance = useQuery({
    queryKey: ["mobile-attendance-summary"],
    queryFn: async () =>
      (await api.get<AttendanceSummary>("/attendances/summary")).data,
  });

  const gpa = useQuery({
    queryKey: ["mobile-gpa", semesterId],
    queryFn: async () =>
      (
        await api.get<GpaSummary>("/grades/gpa", {
          params: semesterId ? { semesterId } : {},
        })
      ).data,
  });

  const grades = useQuery({
    queryKey: ["mobile-grades"],
    queryFn: async () => (await api.get<Grade[]>("/grades")).data,
  });

  const scale = useQuery({
    queryKey: ["mobile-grade-scale"],
    queryFn: async () =>
      (await api.get<GradeScaleItem[]>("/grades/scale")).data,
  });

  const queries = [semesters, courses, attendance, gpa, grades, scale];

  const selected = semesters.data?.find((item) =>
    semesterId ? item.id === semesterId : item.isActive,
  );

  const selectedCourses = (courses.data ?? []).filter(
    (item) => !selected || item.semesterId === selected.id,
  );

  const gradedIds = new Set(grades.data?.map((item) => item.courseId) ?? []);

  const available = (courses.data ?? []).filter(
    (item) => !gradedIds.has(item.id),
  );

  const visibleGrades = (grades.data ?? []).filter(
    (item) => !semesterId || item.course?.semesterId === semesterId,
  );

  function refreshGrades() {
    ["mobile-grades", "mobile-gpa", "mobile-dashboard"].forEach((key) => {
      void client.invalidateQueries({
        queryKey: [key],
      });
    });
  }

  function openEditor(grade: Grade | null) {
    setEditing(grade);

    setCourseId(grade?.courseId ?? available[0]?.id ?? "");

    setMode(grade?.components?.length ? "components" : "final");

    setScore(grade?.finalScore?.toString() ?? "");

    setComponents(
      grade?.components?.length
        ? grade.components.map((item) => ({
            name: item.name,
            score: String(item.score),
            weight: String(item.weight),
          }))
        : [newComponent()],
    );

    setOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!courseId) {
        throw new Error("Pilih mata kuliah");
      }

      const payload = buildGradePayload(mode, score, components);

      if (editing) {
        return api.patch(`/grades/${editing.id}`, payload);
      }

      return api.post("/grades", {
        courseId,
        ...payload,
      });
    },

    onSuccess: () => {
      refreshGrades();
      setOpen(false);
      Alert.alert("Berhasil", "Nilai tersimpan");
    },

    onError: (error) => {
      Alert.alert("Gagal", getRequestError(error));
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/grades/${id}`),

    onSuccess: refreshGrades,

    onError: (error) => {
      Alert.alert("Gagal", getRequestError(error));
    },
  });

  function update(
    index: number,
    field: keyof GradeComponentDraft,
    value: string,
  ) {
    setComponents((previous) =>
      previous.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    );
  }

  return (
    <Screen
      refreshing={queries.some((query) => query.isRefetching)}
      onRefresh={() => {
        queries.forEach((query) => {
          void query.refetch();
        });
      }}
      contentContainerStyle={styles.container}
    >
      <Text style={styles.title}>Semester dan nilai</Text>

      <Text style={styles.muted}>Ringkasan akademik dan kalkulator IPK.</Text>

      {queries.some((query) => query.isError) && (
        <Text style={styles.muted}>
          Sebagian data gagal dimuat. Tarik layar untuk mencoba lagi.
        </Text>
      )}

      <View style={styles.row}>
        <AppButton
          title="Semester aktif"
          size="small"
          variant={!semesterId ? "primary" : "outline"}
          onPress={() => setSemesterId("")}
        />

        {semesters.data?.map((item) => (
          <AppButton
            key={item.id}
            title={item.name}
            size="small"
            variant={semesterId === item.id ? "primary" : "outline"}
            onPress={() => setSemesterId(item.id)}
          />
        ))}
      </View>

      <Card style={styles.primary}>
        <Text style={styles.white}>IP SEMESTER</Text>

        <Text style={styles.number}>
          {gpa.data ? gpa.data.gpa.toFixed(2) : "—"}
        </Text>

        <Text style={styles.white}>
          {gpa.data?.semesterName ?? "Belum ada semester aktif"} ·{" "}
          {gpa.data?.totalCredits ?? 0} SKS dinilai
        </Text>
      </Card>

      <Card style={styles.group}>
        <Text style={styles.heading}>IPK kumulatif</Text>

        <Text style={styles.value}>
          {gpa.data ? gpa.data.cumulativeGpa.toFixed(2) : "—"}
        </Text>

        <Text style={styles.muted}>
          {gpa.data?.cumulativeCredits ?? 0} SKS dinilai · seluruh semester
        </Text>
      </Card>

      <Card style={styles.group}>
        <Text style={styles.heading}>Presensi seluruh data</Text>

        <Text style={styles.value}>
          {attendance.data ? `${attendance.data.percentage}%` : "—"}
        </Text>

        <Text style={styles.muted}>
          Hadir: {attendance.data?.present ?? 0} · Izin:{" "}
          {attendance.data?.permitted ?? 0} · Sakit:{" "}
          {attendance.data?.sick ?? 0} · Alpa: {attendance.data?.absent ?? 0}
        </Text>
      </Card>

      <AcademicQuickActions courses={selectedCourses} />

      <Card style={styles.group}>
        <Text style={styles.heading}>Semester</Text>

        {selected ? (
          <>
            <Text style={styles.label}>
              {selected.name} · {selected.academicYear}
            </Text>

            <Text style={styles.muted}>
              {formatDate(selected.startDate)} hingga{" "}
              {formatDate(selected.endDate)}
            </Text>
          </>
        ) : (
          <Text style={styles.muted}>Belum ada semester aktif.</Text>
        )}

        <Text style={styles.heading}>Mata kuliah</Text>

        {selectedCourses.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.label}>{item.name}</Text>

            <Text style={styles.muted}>
              {item.code} · {item.credits} SKS ·{" "}
              {item.lecturer ?? "Dosen belum ditentukan"} · {item.room ?? "—"}
            </Text>
          </View>
        ))}
      </Card>

      <Card style={styles.group}>
        <Text style={styles.heading}>Simulasi target nilai</Text>

        <AppInput
          label="Rata-rata berbobot komponen selesai"
          keyboardType="decimal-pad"
          value={average}
          onChangeText={setAverage}
        />

        <AppInput
          label="Total bobot selesai (%)"
          keyboardType="decimal-pad"
          value={completedWeight}
          onChangeText={setCompletedWeight}
        />

        <AppInput
          label="Target nilai akhir"
          keyboardType="decimal-pad"
          value={target}
          onChangeText={setTarget}
        />

        <Text style={styles.label}>
          {requiredScoreLabel(
            calculateRequiredScore(average, completedWeight, target),
          )}
        </Text>
      </Card>

      <Card style={styles.group}>
        <Text style={styles.heading}>Skala nilai</Text>

        <Text style={styles.muted}>
          {scale.data
            ?.map(
              (item) =>
                `${item.letter} ≥ ${item.minimum} (${item.weight.toFixed(2)})`,
            )
            .join(" · ")}
        </Text>
      </Card>

      <Card style={styles.group}>
        <Text style={styles.heading}>Daftar nilai</Text>

        <AppButton
          title="Tambah nilai"
          disabled={!grades.isSuccess || !available.length || save.isPending}
          onPress={() => openEditor(null)}
        />

        {grades.isSuccess && !visibleGrades.length && (
          <Text style={styles.muted}>Belum ada nilai.</Text>
        )}

        {visibleGrades.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.label}>
              {item.course?.name ?? item.courseId}
            </Text>

            <Text style={styles.muted}>
              Nilai: {item.finalScore?.toFixed(2) ?? "—"} · {item.letter ?? "—"}{" "}
              · Bobot: {item.weight?.toFixed(2) ?? "—"}
            </Text>

            <View style={styles.row}>
              <AppButton
                title="Edit"
                size="small"
                variant="outline"
                disabled={save.isPending}
                onPress={() => openEditor(item)}
              />

              <AppButton
                title="Hapus"
                size="small"
                variant="danger"
                disabled={remove.isPending}
                onPress={() =>
                  Alert.alert("Hapus nilai?", "Data nilai akan dihapus.", [
                    {
                      text: "Batal",
                      style: "cancel",
                    },
                    {
                      text: "Hapus",
                      style: "destructive",
                      onPress: () => remove.mutate(item.id),
                    },
                  ])
                }
              />
            </View>
          </View>
        ))}
      </Card>

      {open && (
        <Card style={styles.group}>
          <Text style={styles.heading}>
            {editing ? "Edit nilai" : "Tambah nilai"}
          </Text>

          {editing ? (
            <Text style={styles.label}>
              {editing.course?.name ?? editing.courseId}
            </Text>
          ) : (
            <View style={styles.row}>
              {available.map((item) => (
                <AppButton
                  key={item.id}
                  title={item.name}
                  size="small"
                  variant={courseId === item.id ? "primary" : "outline"}
                  onPress={() => setCourseId(item.id)}
                />
              ))}
            </View>
          )}

          <View style={styles.row}>
            <AppButton
              title="Nilai akhir"
              size="small"
              variant={mode === "final" ? "primary" : "outline"}
              disabled={!!editing?.components?.length}
              onPress={() => setMode("final")}
            />

            <AppButton
              title="Komponen"
              size="small"
              variant={mode === "components" ? "primary" : "outline"}
              onPress={() => setMode("components")}
            />
          </View>

          {mode === "final" ? (
            <AppInput
              label="Nilai akhir (0–100)"
              value={score}
              keyboardType="decimal-pad"
              onChangeText={setScore}
            />
          ) : (
            <View style={styles.group}>
              {components.map((item, index) => (
                <View key={index} style={styles.item}>
                  <AppInput
                    label="Nama komponen"
                    value={item.name}
                    onChangeText={(value) => update(index, "name", value)}
                  />

                  <AppInput
                    label="Nilai"
                    value={item.score}
                    keyboardType="decimal-pad"
                    onChangeText={(value) => update(index, "score", value)}
                  />

                  <AppInput
                    label="Bobot (%)"
                    value={item.weight}
                    keyboardType="decimal-pad"
                    onChangeText={(value) => update(index, "weight", value)}
                  />

                  <AppButton
                    title="Hapus komponen"
                    variant="ghost"
                    disabled={components.length === 1}
                    onPress={() =>
                      setComponents((previous) =>
                        previous.filter((_, i) => i !== index),
                      )
                    }
                  />
                </View>
              ))}

              <AppButton
                title="Tambah komponen"
                variant="outline"
                disabled={components.length >= 30}
                onPress={() =>
                  setComponents((previous) => [...previous, newComponent()])
                }
              />

              <Text style={styles.muted}>Total bobot harus tepat 100%.</Text>
            </View>
          )}

          <AppButton
            title="Simpan nilai"
            loading={save.isPending}
            onPress={() => save.mutate()}
          />

          <AppButton
            title="Batal"
            variant="ghost"
            disabled={save.isPending}
            onPress={() => setOpen(false)}
          />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  group: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    fontSize: 29,
    fontWeight: "900",
    color: colors.text,
  },
  heading: {
    fontSize: 19,
    fontWeight: "900",
    color: colors.text,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  muted: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.textMuted,
  },
  primary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    gap: 12,
  },
  white: {
    color: colors.white,
    fontWeight: "700",
  },
  number: {
    color: colors.white,
    fontSize: 48,
    fontWeight: "900",
  },
  value: {
    color: colors.primary,
    fontSize: 40,
    fontWeight: "900",
  },
  item: {
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
