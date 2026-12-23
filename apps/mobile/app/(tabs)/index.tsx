import type {
  Assignment,
  Course,
  DashboardSummary,
  Exam,
  Schedule,
} from "@kampushub/contracts";
import type { WorkspaceActivity } from "@kampushub/contracts/workspace";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { AcademicQuickActions } from "@/components/academic-quick-actions";
import { AcademicSetup } from "@/components/academic-setup";
import { AppButton } from "@/components/ui/app-button";
import { AppInput } from "@/components/ui/app-input";
import { Badge } from "@/components/ui/badge";
import { Screen } from "@/components/screen";
import { LoadingScreen } from "@/components/loading-screen";
import { Card } from "@/components/ui/card";
import { colors } from "@/constants/app-theme";
import { api, getRequestError } from "@/lib/api";
import { assignmentStatusLabels } from "@/lib/format";
import { uploadMobileWorkspaceFile } from "@/lib/workspace-files";
import { useAuthStore } from "@/stores/auth-store";

interface MobileDashboardSummary extends DashboardSummary {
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

function formatTime(value: string, zone: string, withTime = true) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: zone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime
      ? {
          hour: "2-digit",
          minute: "2-digit",
        }
      : {}),
  }).format(new Date(value));
}

function greeting(zone: string) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );

  return hour < 11
    ? "Selamat pagi"
    : hour < 15
      ? "Selamat siang"
      : hour < 18
        ? "Selamat sore"
        : "Selamat malam";
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>

      {subtitle && <Text style={styles.sub}>{subtitle}</Text>}

      <Card style={styles.sectionCard}>{children}</Card>
    </View>
  );
}

function ScheduleItem({ schedule }: { schedule: Schedule }) {
  return (
    <View style={styles.listItem}>
      <View
        style={[
          styles.indicator,
          {
            backgroundColor: schedule.course?.color ?? colors.success,
          },
        ]}
      />

      <View style={styles.listContent}>
        <Text numberOfLines={1} style={styles.listTitle}>
          {schedule.course?.name ?? "Mata kuliah"}
        </Text>

        <Text style={styles.sub}>
          {schedule.startTime}–{schedule.endTime}
          {schedule.room ? ` · ${schedule.room}` : ""}
        </Text>
      </View>
    </View>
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
    <View style={styles.listItem}>
      <View style={[styles.iconBox, { backgroundColor: colors.dangerMuted }]}>
        <Ionicons
          name="document-text-outline"
          size={19}
          color={colors.danger}
        />
      </View>

      <View style={styles.listContent}>
        <Text style={styles.listTitle}>{assignment.title}</Text>

        <Text style={styles.sub}>
          {assignment.course?.name ?? "Mata kuliah"}
        </Text>

        <Text style={styles.deadline}>
          {formatTime(assignment.deadline, zone)} ·{" "}
          {assignmentStatusLabels[assignment.status]}
        </Text>
      </View>
    </View>
  );
}

function ExamItem({ exam, zone }: { exam: Exam; zone: string }) {
  return (
    <View style={styles.listItem}>
      <View style={[styles.iconBox, { backgroundColor: colors.warningMuted }]}>
        <Ionicons name="school-outline" size={19} color={colors.warning} />
      </View>

      <View style={styles.listContent}>
        <Text style={styles.listTitle}>{exam.title}</Text>

        <Text style={styles.sub}>{exam.course?.name ?? "Mata kuliah"}</Text>

        <Text style={styles.examDate}>
          {formatTime(exam.examDate, zone, false)} ·{" "}
          {exam.startTime ?? "Sepanjang hari"}
        </Text>
      </View>
    </View>
  );
}

function QuickUpload({
  courses,
  userId,
}: {
  courses: Course[];
  userId: string;
}) {
  const client = useQueryClient();

  const [open, setOpen] = useState(false);
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, setMessage] = useState("");

  const selected = courses.some((course) => course.id === courseId);

  async function upload() {
    if (
      lock.current ||
      !selected ||
      useAuthStore.getState().user?.id !== userId
    ) {
      return;
    }

    lock.current = true;
    setBusy(true);
    setMessage("");

    try {
      const uploaded = await uploadMobileWorkspaceFile({
        kind: "material",
        courseId,
        title: title.trim(),
      });

      if (!uploaded || useAuthStore.getState().user?.id !== userId) {
        return;
      }

      setTitle("");
      setOpen(false);
      setMessage("Materi berhasil diunggah.");

      await client.invalidateQueries({
        queryKey: ["workspace", userId],
      });
    } catch (error) {
      setMessage(getRequestError(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.section}>
      <Card style={styles.sectionCard}>
        <AppButton
          title={open ? "Tutup unggah materi" : "Unggah materi"}
          variant="outline"
          disabled={busy}
          onPress={() => {
            setOpen(!open);
            setMessage("");
          }}
        />

        {open && (
          <View style={styles.form}>
            <Text style={styles.listTitle}>Pilih mata kuliah</Text>

            {courses.map((course) => (
              <Pressable
                key={course.id}
                accessibilityRole="radio"
                accessibilityState={{
                  checked: courseId === course.id,
                  disabled: busy,
                }}
                disabled={busy}
                onPress={() => setCourseId(course.id)}
                style={[
                  styles.choice,
                  courseId === course.id && styles.choiceSelected,
                ]}
              >
                <Text style={styles.listTitle}>{course.name}</Text>
              </Pressable>
            ))}

            <AppInput
              label="Judul materi (opsional)"
              value={title}
              onChangeText={setTitle}
              maxLength={160}
              editable={!busy}
              placeholder="Nama file digunakan jika kosong"
            />

            <AppButton
              title="Pilih dan unggah file"
              loading={busy}
              disabled={!selected}
              onPress={upload}
            />

            <Text style={styles.sub}>Maksimal 10 MiB per file.</Text>
          </View>
        )}

        {message ? (
          <Text accessibilityLiveRegion="polite" style={styles.sub}>
            {message}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}

export default function DashboardScreen() {
  const user = useAuthStore((state) => state.user);
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);

      return () => setFocused(false);
    }, []),
  );

  const query = useQuery({
    queryKey: ["mobile-dashboard", user?.id],
    queryFn: async () =>
      (await api.get<MobileDashboardSummary>("/dashboard")).data,
    enabled: Boolean(user),
    refetchInterval: focused ? 10000 : false,
  });

  const data = query.data;
  const activeSemesterId = data?.activeSemester?.id;

  const coursesQuery = useQuery({
    queryKey: ["mobile-courses", activeSemesterId, user?.id],
    enabled: Boolean(activeSemesterId),
    queryFn: async () =>
      (
        await api.get<Course[]>("/courses", {
          params: {
            semesterId: activeSemesterId,
          },
        })
      ).data,
  });

  if (query.isPending && !data) {
    return <LoadingScreen message="Memuat ringkasan akademik" />;
  }

  if (!data || query.isError) {
    return (
      <Screen>
        <Card style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Dashboard gagal dimuat</Text>

          <Text style={styles.sub}>{getRequestError(query.error)}</Text>

          <AppButton
            title="Coba lagi"
            loading={query.isFetching}
            onPress={() => void query.refetch()}
          />
        </Card>
      </Screen>
    );
  }

  const zone = data.timezone;
  const displayName = user?.profile?.name ?? "Mahasiswa";

  const metrics: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string | number;
    tint: string;
    background: string;
  }[] = [
    {
      icon: "time-outline",
      label: "Kelas hari ini",
      value: data.todaySchedules.length,
      tint: colors.success,
      background: colors.successMuted,
    },
    {
      icon: "alert-circle-outline",
      label: "Terlambat",
      value: data.overdueCount,
      tint: colors.danger,
      background: colors.dangerMuted,
    },
    {
      icon: "checkmark-circle-outline",
      label: "Kehadiran",
      value:
        data.attendance.total > data.attendance.cancelled
          ? `${data.attendance.percentage}%`
          : "—",
      tint: colors.warning,
      background: colors.warningMuted,
    },
    {
      icon: "school-outline",
      label: "IP semester",
      value: data.gpa.totalCredits > 0 ? data.gpa.gpa.toFixed(2) : "—",
      tint: colors.success,
      background: colors.successMuted,
    },
    {
      icon: "school-outline",
      label: "IPK kumulatif",
      value:
        data.gpa.cumulativeCredits > 0
          ? data.gpa.cumulativeGpa.toFixed(2)
          : "—",
      tint: colors.info,
      background: colors.infoMuted,
    },
  ];

  const columns = width >= 768 && fontScale <= 1.25 ? 3 : 2;

  return (
    <Screen
      refreshing={query.isRefetching || coursesQuery.isRefetching}
      onRefresh={() => {
        void query.refetch();

        if (activeSemesterId) {
          void coursesQuery.refetch();
        }
      }}
    >
      <View style={styles.header}>
        <View style={styles.listContent}>
          <Text style={styles.sub}>{greeting(zone)},</Text>

          <Text style={styles.name}>{displayName.split(" ")[0]}</Text>
        </View>

        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {displayName.charAt(0).toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.semesterRow}>
        <Text style={styles.listTitle}>
          {data.activeSemester?.name ?? "Belum ada semester aktif"}
        </Text>

        {data.activeSemester && (
          <Badge label={data.activeSemester.academicYear} tone="success" />
        )}
      </View>

      <View style={styles.metrics}>
        {metrics.map((metric) => (
          <Card
            key={metric.label}
            style={[
              styles.metricCard,
              {
                flexBasis: columns === 3 ? "30%" : "46%",
              },
            ]}
          >
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: metric.background,
                },
              ]}
            >
              <Ionicons name={metric.icon} color={metric.tint} size={21} />
            </View>

            <Text style={styles.metricValue}>{metric.value}</Text>

            <Text style={styles.sub}>{metric.label}</Text>
          </Card>
        ))}
      </View>

      <View style={styles.section}>
        {!data.activeSemester ||
        (coursesQuery.isSuccess && !coursesQuery.data.length) ? (
          <AcademicSetup
            key={activeSemesterId ?? "no-semester"}
            activeSemester={data.activeSemester ?? null}
          />
        ) : coursesQuery.isSuccess ? (
          <>
            <AcademicQuickActions courses={coursesQuery.data} />

            {user && (
              <QuickUpload
                key={`${user.id}-${activeSemesterId}`}
                courses={coursesQuery.data}
                userId={user.id}
              />
            )}
          </>
        ) : coursesQuery.isError ? (
          <Card style={styles.sectionCard}>
            <Text style={styles.listTitle}>Mata kuliah gagal dimuat.</Text>

            <AppButton
              title="Coba lagi"
              onPress={() => void coursesQuery.refetch()}
            />
          </Card>
        ) : null}
      </View>

      <Section title="Produktivitas tugas" subtitle="Progres semester aktif">
        <Text style={styles.metricValue}>
          {data.productivity.completionPercentage}%
        </Text>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressBar,
              {
                width: `${data.productivity.completionPercentage}%`,
              },
            ]}
          />
        </View>

        <View style={styles.semesterRow}>
          <Text style={styles.sub}>
            {data.productivity.completedAssignments} selesai/dikumpulkan
          </Text>

          <Text style={styles.sub}>
            {data.productivity.totalAssignments} total
          </Text>
        </View>
      </Section>

      <Section
        title="Jadwal hari ini"
        subtitle="Perkuliahan yang perlu diikuti"
      >
        {data.todaySchedules.length ? (
          data.todaySchedules.map((schedule) => (
            <ScheduleItem key={schedule.id} schedule={schedule} />
          ))
        ) : (
          <Text style={styles.sub}>Tidak ada jadwal kuliah hari ini.</Text>
        )}
      </Section>

      <Section
        title="Deadline terdekat"
        subtitle={`Maksimal ${data.upcomingDays} hari ke depan`}
      >
        {data.upcomingAssignments.length ? (
          data.upcomingAssignments
            .slice(0, 4)
            .map((assignment) => (
              <AssignmentItem
                key={assignment.id}
                assignment={assignment}
                zone={zone}
              />
            ))
        ) : (
          <Text style={styles.sub}>Tidak ada deadline dalam waktu dekat.</Text>
        )}
      </Section>

      <Section title="Ujian mendatang">
        {data.upcomingExams.length ? (
          data.upcomingExams
            .slice(0, 4)
            .map((exam) => <ExamItem key={exam.id} exam={exam} zone={zone} />)
        ) : (
          <Text style={styles.sub}>Belum ada ujian dalam waktu dekat.</Text>
        )}
      </Section>

      {data.overdueAssignments.length > 0 && (
        <Section title="Perlu segera ditangani">
          {data.overdueAssignments.slice(0, 3).map((assignment) => (
            <AssignmentItem
              key={assignment.id}
              assignment={assignment}
              zone={zone}
            />
          ))}
        </Section>
      )}

      <Section title="Notifikasi terbaru">
        {data.notifications.length ? (
          data.notifications.map((item) => (
            <View key={item.id} style={styles.listContent}>
              <Text style={styles.listTitle}>{item.title}</Text>

              <Text style={styles.sub}>{item.message}</Text>

              <Text style={styles.sub}>{formatTime(item.createdAt, zone)}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.sub}>Tidak ada notifikasi belum dibaca.</Text>
        )}

        <AppButton
          title="Semua notifikasi"
          variant="outline"
          onPress={() => router.push("/notifications")}
        />
      </Section>

      <Section title="Aktivitas kelompok terbaru">
        {data.groupActivity.length ? (
          data.groupActivity.map((item) => (
            <View key={item.id} style={styles.listContent}>
              <Text style={styles.listTitle}>{item.groupName}</Text>

              <Text style={styles.sub}>
                {item.name} — {item.action}
              </Text>

              <Text style={styles.sub}>{formatTime(item.createdAt, zone)}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.sub}>Belum ada aktivitas kelompok.</Text>
        )}

        <AppButton
          title="Buka workspace"
          variant="outline"
          onPress={() => router.push("/workspace")}
        />
      </Section>

      <Text style={[styles.sub, styles.section]}>
        IP dan IPK merupakan estimasi berdasarkan nilai yang dicatat, bukan
        transkrip resmi.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  name: {
    marginTop: 3,
    color: colors.text,
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: -1,
  },
  avatar: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: "#E5C996",
  },
  avatarText: {
    color: "#493819",
    fontSize: 18,
    fontWeight: "900",
  },
  semesterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  metrics: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 18,
  },
  metricCard: {
    flexGrow: 1,
    minWidth: 0,
    minHeight: 135,
  },
  metricValue: {
    marginTop: 12,
    color: colors.text,
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  iconBox: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
  },
  section: {
    marginTop: 22,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
  },
  sectionCard: {
    gap: 12,
    marginTop: 8,
  },
  sub: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  listContent: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  listTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  indicator: {
    width: 4,
    alignSelf: "stretch",
    borderRadius: 4,
  },
  deadline: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: "700",
  },
  examDate: {
    color: colors.warning,
    fontSize: 12,
    fontWeight: "700",
  },
  progressTrack: {
    height: 10,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: colors.surfaceMuted,
  },
  progressBar: {
    height: "100%",
    borderRadius: 10,
    backgroundColor: colors.success,
  },
  form: {
    gap: 10,
  },
  choice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    minHeight: 44,
  },
  choiceSelected: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.primary,
  },
});
