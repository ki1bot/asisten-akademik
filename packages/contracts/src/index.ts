export type Role = "STUDENT" | "ADMIN";

export type SemesterType = "ODD" | "EVEN";

export type LectureType = "OFFLINE" | "ONLINE" | "HYBRID";

export type AssignmentStatus =
  | "TODO"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "COMPLETED"
  | "OVERDUE";

export type AssignmentPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type ExamType =
  | "MIDTERM"
  | "FINAL"
  | "QUIZ"
  | "PRACTICUM"
  | "PRESENTATION"
  | "THESIS_DEFENSE";

export type AttendanceStatus =
  | "PRESENT"
  | "PERMITTED"
  | "SICK"
  | "ABSENT"
  | "CANCELLED"
  | "REPLACEMENT";

export type NotificationType =
  | "SYSTEM"
  | "ASSIGNMENT"
  | "SCHEDULE"
  | "EXAM"
  | "ATTENDANCE"
  | "GRADE";

export interface Profile {
  id: string;
  name: string;
  studentId: string | null;
  university: string | null;
  faculty: string | null;
  major: string | null;
  timezone: string;
}

export interface User {
  id: string;
  email: string;
  role: Role;
  emailVerifiedAt: string | null;
  profile: Profile | null;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface Semester {
  id: string;
  name: string;
  academicYear: string;
  type: SemesterType;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    courses: number;
  };
}

export interface Course {
  id: string;
  semesterId: string;
  code: string;
  name: string;
  credits: number;
  lecturer: string | null;
  room: string | null;
  color: string;
  notes: string | null;
  semester?: Semester;
  createdAt: string;
  updatedAt: string;
}

export interface Schedule {
  id: string;
  courseId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string | null;
  lectureType: LectureType;
  onlineUrl: string | null;
  reminderMinutes: number | null;
  course?: Course;
  createdAt: string;
  updatedAt: string;
}

export interface Assignment {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  deadline: string;
  priority: AssignmentPriority;
  status: AssignmentStatus;
  attachmentUrl: string | null;
  reminderAt: string | null;
  submittedAt: string | null;
  course?: Course;
  createdAt: string;
  updatedAt: string;
}

export interface Exam {
  id: string;
  courseId: string;
  type: ExamType;
  title: string;
  examDate: string;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  topics: string | null;
  reminderAt: string | null;
  course?: Course;
  createdAt: string;
  updatedAt: string;
}

export interface Attendance {
  id: string;
  courseId: string;
  meetingDate: string;
  status: AttendanceStatus;
  notes: string | null;
  course?: Course;
  createdAt: string;
  updatedAt: string;
}

export interface GradeComponent {
  id: string;
  name: string;
  score: number;
  weight: number;
}

export interface Grade {
  id: string;
  courseId: string;
  finalScore: number | null;
  letter: string | null;
  weight: number | null;
  course?: Course;
  components: GradeComponent[];
  createdAt: string;
  updatedAt: string;
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  readAt: string | null;
  scheduledFor: string | null;
  createdAt: string;
}

export interface GpaSummary {
  semesterId: string | null;
  semesterName: string | null;
  totalCredits: number;
  totalQualityPoints: number;
  gpa: number;
  grades: Grade[];
  cumulativeGpa: number;
  cumulativeCredits: number;
  cumulativeQualityPoints: number;
}

export interface AttendanceSummary {
  total: number;
  present: number;
  permitted: number;
  sick: number;
  absent: number;
  cancelled: number;
  replacement: number;
  percentage: number;
}

export interface DashboardSummary {
  activeSemester: Semester | null;
  todaySchedules: Schedule[];
  upcomingAssignments: Assignment[];
  overdueAssignments: Assignment[];
  upcomingExams: Exam[];
  attendance: AttendanceSummary;
  gpa: GpaSummary;
  notifications: Notification[];
}

export interface ApiErrorResponse {
  statusCode: number;
  message: string | string[];
  error?: string;
}

export interface GradeScaleItem {
  minimum: number;
  letter: string;
  weight: number;
}

export interface GradeComponentDraft {
  name: string;
  score: string;
  weight: string;
}

export type GradePayload =
  | {
      finalScore: number;
    }
  | {
      components: {
        name: string;
        score: number;
        weight: number;
      }[];
    };

export function parseGradeNumber(value: string): number {
  const normalized = value.trim().replace(",", ".");

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return NaN;
  }

  const number = Number(normalized);

  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : NaN;
}

export function buildGradePayload(
  mode: "final" | "components",
  finalScore: string,
  components: GradeComponentDraft[],
): GradePayload {
  if (mode === "final") {
    const score = parseGradeNumber(finalScore);

    if (!Number.isFinite(score)) {
      throw new Error(
        "Nilai akhir harus antara 0 dan 100, maksimal dua desimal",
      );
    }

    return {
      finalScore: score,
    };
  }

  if (!components.length || components.length > 30) {
    throw new Error("Komponen nilai harus berjumlah 1 sampai 30");
  }

  const parsed = components.map((item) => {
    const name = item.name.trim();
    const score = parseGradeNumber(item.score);
    const weight = parseGradeNumber(item.weight);

    if (
      !name ||
      name.length > 100 ||
      !Number.isFinite(score) ||
      !Number.isFinite(weight) ||
      weight <= 0
    ) {
      throw new Error("Nama, nilai, atau bobot komponen tidak valid");
    }

    return {
      name,
      score,
      weight,
    };
  });

  const totalWeight = parsed.reduce(
    (sum, item) => sum + Math.round(item.weight * 100),
    0,
  );

  if (totalWeight !== 10000) {
    throw new Error("Total bobot komponen harus tepat 100%");
  }

  return {
    components: parsed,
  };
}

export function calculateRequiredScore(
  average: string,
  completedWeight: string,
  target: string,
): number | null {
  const a = parseGradeNumber(average);
  const w = parseGradeNumber(completedWeight);
  const t = parseGradeNumber(target);

  if (![a, w, t].every(Number.isFinite) || w >= 100) {
    return null;
  }

  return Math.max(0, (t * 100 - a * w) / (100 - w));
}

export function requiredScoreLabel(score: number | null): string {
  if (score === null) {
    return "Masukkan angka yang valid dan bobot selesai kurang dari 100%";
  }

  if (score > 100 + 1e-9) {
    return "Target tidak dapat dicapai dengan sisa bobot yang tersedia";
  }

  const rounded = Math.ceil((Math.min(score, 100) - 1e-9) * 100) / 100;

  return `Rata-rata minimum pada sisa komponen: ${rounded.toFixed(2)}`;
}
