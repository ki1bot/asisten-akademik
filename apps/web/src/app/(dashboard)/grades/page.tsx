"use client";

import {
  buildGradePayload,
  calculateRequiredScore,
  requiredScoreLabel,
  type Course,
  type GpaSummary,
  type Grade,
  type GradeComponentDraft,
  type GradeScaleItem,
  type Semester,
} from "@kampushub/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LoadingState } from "@/components/loading-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { api, getRequestError } from "@/lib/api";

const newComponent = (): GradeComponentDraft => ({
  name: "",
  score: "",
  weight: "",
});

export default function GradesPage() {
  const queryClient = useQueryClient();

  const [semesterId, setSemesterId] = useState("");
  const [editing, setEditing] = useState<Grade | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [courseId, setCourseId] = useState("");
  const [mode, setMode] = useState<"final" | "components">("final");
  const [finalScore, setFinalScore] = useState("");
  const [components, setComponents] = useState<GradeComponentDraft[]>([
    newComponent(),
  ]);

  const [average, setAverage] = useState("80");
  const [completedWeight, setCompletedWeight] = useState("60");
  const [target, setTarget] = useState("85");

  const semesters = useQuery({
    queryKey: ["semesters"],
    queryFn: async () => (await api.get<Semester[]>("/semesters")).data,
  });

  const courses = useQuery({
    queryKey: ["courses"],
    queryFn: async () => (await api.get<Course[]>("/courses")).data,
  });

  const grades = useQuery({
    queryKey: ["grades"],
    queryFn: async () => (await api.get<Grade[]>("/grades")).data,
  });

  const gpa = useQuery({
    queryKey: ["grades", "gpa", semesterId],
    queryFn: async () =>
      (
        await api.get<GpaSummary>("/grades/gpa", {
          params: semesterId ? { semesterId } : {},
        })
      ).data,
  });

  const scale = useQuery({
    queryKey: ["grades", "scale"],
    queryFn: async () =>
      (await api.get<GradeScaleItem[]>("/grades/scale")).data,
  });

  const gradedIds = new Set(grades.data?.map((grade) => grade.courseId) ?? []);

  const availableCourses =
    courses.data?.filter((course) => !gradedIds.has(course.id)) ?? [];

  const visibleGrades = (grades.data ?? []).filter(
    (grade) => !semesterId || grade.course?.semesterId === semesterId,
  );

  function refresh() {
    void queryClient.invalidateQueries({
      queryKey: ["grades"],
    });

    void queryClient.invalidateQueries({
      queryKey: ["dashboard"],
    });
  }

  function openEditor(grade: Grade | null) {
    setEditing(grade);

    setCourseId(grade?.courseId ?? availableCourses[0]?.id ?? "");

    setMode(grade?.components?.length ? "components" : "final");

    setFinalScore(grade?.finalScore?.toString() ?? "");

    setComponents(
      grade?.components?.length
        ? grade.components.map((item) => ({
            name: item.name,
            score: String(item.score),
            weight: String(item.weight),
          }))
        : [newComponent()],
    );

    setModalOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!courseId) {
        throw new Error("Pilih mata kuliah");
      }

      const payload = buildGradePayload(mode, finalScore, components);

      if (editing) {
        return api.patch(`/grades/${editing.id}`, payload);
      }

      return api.post("/grades", {
        courseId,
        ...payload,
      });
    },

    onSuccess: () => {
      refresh();
      setModalOpen(false);
      toast.success("Nilai berhasil disimpan");
    },

    onError: (error) => {
      toast.error(getRequestError(error));
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/grades/${id}`),

    onSuccess: () => {
      refresh();
      toast.success("Nilai dihapus");
    },

    onError: (error) => {
      toast.error(getRequestError(error));
    },
  });

  function updateComponent(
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate();
  }

  const queries = [semesters, courses, grades, gpa, scale];

  const hasError = queries.some((query) => query.isError);

  return (
    <div className="grid gap-8">
      <PageHeader
        eyebrow="Performa akademik"
        title="Nilai dan IPK"
        description="Kelola nilai mata kuliah, IP semester, IPK kumulatif, dan simulasi target nilai."
        action={
          <Button
            onClick={() => openEditor(null)}
            disabled={!grades.isSuccess || !availableCourses.length}
          >
            <Plus />
            Tambah nilai
          </Button>
        }
      />

      {hasError && (
        <Card className="grid gap-3 p-4 text-red-700">
          <p>Gagal memuat sebagian data akademik.</p>

          <Button
            variant="outline"
            onClick={() => {
              queries.forEach((query) => {
                void query.refetch();
              });
            }}
          >
            Coba lagi
          </Button>
        </Card>
      )}

      <Field label="Semester" htmlFor="semester">
        <Select
          id="semester"
          value={semesterId}
          onChange={(event) => setSemesterId(event.target.value)}
        >
          <option value="">Semester aktif (IP) / semua nilai (tabel)</option>

          {semesters.data?.map((semester) => (
            <option key={semester.id} value={semester.id}>
              {semester.name} · {semester.academicYear}
            </option>
          ))}
        </Select>
      </Field>

      <section className="grid gap-4 md:grid-cols-2">
        <Card className="bg-[#173c34] p-6 text-white">
          <p className="text-sm font-bold uppercase">IP semester</p>

          <p className="mt-4 text-5xl font-black">
            {gpa.data ? gpa.data.gpa.toFixed(2) : "—"}
          </p>

          <p className="mt-3">
            {gpa.data?.semesterName ?? "Belum ada semester aktif"} ·{" "}
            {gpa.data?.totalCredits ?? 0} SKS dinilai
          </p>
        </Card>

        <Card className="p-6">
          <p className="text-sm font-bold uppercase">IPK kumulatif</p>

          <p className="mt-4 text-5xl font-black">
            {gpa.data ? gpa.data.cumulativeGpa.toFixed(2) : "—"}
          </p>

          <p className="mt-3">
            {gpa.data?.cumulativeCredits ?? 0} SKS dinilai · seluruh semester
          </p>
        </Card>
      </section>

      <Card className="grid gap-4 p-6">
        <h2 className="text-xl font-bold">Simulasi target nilai akhir</h2>

        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Rata-rata berbobot komponen selesai" htmlFor="average">
            <Input
              id="average"
              inputMode="decimal"
              value={average}
              onChange={(event) => setAverage(event.target.value)}
            />
          </Field>

          <Field label="Total bobot selesai (%)" htmlFor="weight">
            <Input
              id="weight"
              inputMode="decimal"
              value={completedWeight}
              onChange={(event) => setCompletedWeight(event.target.value)}
            />
          </Field>

          <Field label="Target nilai akhir" htmlFor="target">
            <Input
              id="target"
              inputMode="decimal"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>
        </div>

        <p className="rounded-xl bg-[#edf1ec] p-4 font-semibold">
          {requiredScoreLabel(
            calculateRequiredScore(average, completedWeight, target),
          )}
        </p>

        <p className="text-sm text-[#68756e]">
          Rata-rata selesai dihitung berdasarkan bobot relatif komponen yang
          sudah dinilai. Simulasi tidak menyimpan nilai.
        </p>
      </Card>

      <Card className="grid gap-3 p-6">
        <h2 className="text-xl font-bold">Skala nilai yang digunakan</h2>

        <div className="flex flex-wrap gap-2">
          {scale.data?.map((item) => (
            <Badge key={item.letter} variant="success">
              {item.letter} ≥ {item.minimum} ({item.weight.toFixed(2)})
            </Badge>
          ))}
        </div>
      </Card>

      {grades.isPending ? (
        <LoadingState />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-[#f0f3ed] text-sm">
                <tr>
                  {[
                    "Mata kuliah",
                    "SKS",
                    "Nilai akhir",
                    "Huruf",
                    "Bobot",
                    "Aksi",
                  ].map((label) => (
                    <th key={label} className="px-5 py-4">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {visibleGrades.map((grade) => (
                  <tr key={grade.id} className="border-t border-[#edf0eb]">
                    <td className="px-5 py-4">
                      <p className="font-bold">
                        {grade.course?.name ?? grade.courseId}
                      </p>

                      <p className="text-xs text-[#68756e]">
                        {grade.course?.semester?.name} ·{" "}
                        {grade.components?.length ?? 0} komponen
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      {grade.course?.credits ?? "—"}
                    </td>

                    <td className="px-5 py-4">
                      {grade.finalScore?.toFixed(2) ?? "—"}
                    </td>

                    <td className="px-5 py-4">{grade.letter ?? "—"}</td>

                    <td className="px-5 py-4">
                      {grade.weight?.toFixed(2) ?? "—"}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Edit nilai"
                          onClick={() => openEditor(grade)}
                        >
                          <Pencil />
                        </Button>

                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Hapus nilai"
                          disabled={remove.isPending}
                          onClick={() => {
                            if (window.confirm("Hapus nilai ini?")) {
                              remove.mutate(grade.id);
                            }
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {grades.isSuccess && !visibleGrades.length && (
            <p className="p-6 text-center text-[#68756e]">Belum ada nilai.</p>
          )}
        </Card>
      )}

      <Modal
        open={modalOpen}
        title={editing ? "Edit nilai" : "Tambah nilai"}
        onClose={() => {
          if (!save.isPending) {
            setModalOpen(false);
          }
        }}
      >
        <form className="grid gap-4" onSubmit={submit}>
          <Field label="Mata kuliah" htmlFor="course">
            <Select
              id="course"
              value={courseId}
              disabled={!!editing || save.isPending}
              onChange={(event) => setCourseId(event.target.value)}
              required
            >
              <option value="">Pilih mata kuliah</option>

              {(editing
                ? (courses.data?.filter(
                    (course) => course.id === editing.courseId,
                  ) ?? [])
                : availableCourses
              ).map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name} · {course.code}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Metode input" htmlFor="mode">
            <Select
              id="mode"
              value={mode}
              disabled={!!editing?.components?.length || save.isPending}
              onChange={(event) =>
                setMode(
                  event.target.value === "components" ? "components" : "final",
                )
              }
            >
              <option value="final">Nilai akhir langsung</option>

              <option value="components">Komponen berbobot</option>
            </Select>
          </Field>

          {mode === "final" ? (
            <Field label="Nilai akhir (0–100)" htmlFor="finalScore">
              <Input
                id="finalScore"
                inputMode="decimal"
                value={finalScore}
                onChange={(event) => setFinalScore(event.target.value)}
                required
              />
            </Field>
          ) : (
            <div className="grid gap-3">
              {components.map((item, index) => (
                <div
                  key={index}
                  className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                >
                  <Field label="Komponen" htmlFor={`name-${index}`}>
                    <Input
                      id={`name-${index}`}
                      value={item.name}
                      placeholder="UTS"
                      onChange={(event) =>
                        updateComponent(index, "name", event.target.value)
                      }
                      required
                    />
                  </Field>

                  <Field label="Nilai" htmlFor={`score-${index}`}>
                    <Input
                      id={`score-${index}`}
                      inputMode="decimal"
                      value={item.score}
                      onChange={(event) =>
                        updateComponent(index, "score", event.target.value)
                      }
                      required
                    />
                  </Field>

                  <Field label="Bobot (%)" htmlFor={`weight-${index}`}>
                    <Input
                      id={`weight-${index}`}
                      inputMode="decimal"
                      value={item.weight}
                      onChange={(event) =>
                        updateComponent(index, "weight", event.target.value)
                      }
                      required
                    />
                  </Field>

                  <Button
                    className="self-end"
                    variant="ghost"
                    size="icon"
                    aria-label="Hapus komponen"
                    disabled={components.length === 1 || save.isPending}
                    onClick={() =>
                      setComponents((previous) =>
                        previous.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}

              <Button
                variant="outline"
                disabled={components.length >= 30 || save.isPending}
                onClick={() =>
                  setComponents((previous) => [...previous, newComponent()])
                }
              >
                <Plus />
                Tambah komponen
              </Button>

              <p className="text-sm">Total bobot harus tepat 100%.</p>
            </div>
          )}

          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Menyimpan..." : "Simpan nilai"}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
