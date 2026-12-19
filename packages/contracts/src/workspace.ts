import type { AssignmentStatus } from "./index";

export interface AccountPreferences {
  emailReminder: boolean;
  theme: "light" | "dark";
}

export interface WorkspaceOption {
  id: string;
  name: string;
}

export interface WorkspaceAssignment {
  id: string;
  title: string;
  status: AssignmentStatus;
  updatedAt: string;
}

export interface WorkspaceNote {
  id: string;
  title: string;
  body: string;
  courseId?: string;
  userId?: string;
  updatedAt: string;
}

export interface WorkspaceFile {
  id: string;
  name: string;
  title?: string;
  courseId?: string;
  folderId?: string | null;
  assignmentId?: string;
  userId?: string;
  size?: number;
}

export interface WorkspaceGroup {
  id: string;
  name: string;
  role: "OWNER" | "MEMBER";
  inviteCode: string | null;
}

export interface WorkspaceMember {
  userId: string;
  name: string;
  role: "OWNER" | "MEMBER";
}

export interface WorkspaceTask {
  id: string;
  title: string;
  assigneeId: string | null;
  status: "TODO" | "IN_PROGRESS" | "COMPLETED";
  deadline: string | null;
}

export interface WorkspaceComment {
  id: string;
  name: string;
  body: string;
  createdAt: string;
}

export interface WorkspaceActivity {
  id: string;
  name: string;
  action: string;
  createdAt: string;
}

export interface PersonalBackup {
  id: string;
  createdAt: string;
}

export interface WorkspaceSession {
  id: string;
  deviceName: string | null;
  ipAddress: string | null;
  expiresAt: string;
  lastUsedAt: string;
}

export interface WorkspaceSearchResult {
  id: string;
  title: string;
  kind: string;
}

export interface WorkspaceData {
  folders: WorkspaceOption[];
  courses: WorkspaceOption[];
  assignments: WorkspaceAssignment[];
  materials: WorkspaceFile[];
  attachments: WorkspaceFile[];
  notes: WorkspaceNote[];
  groups: WorkspaceGroup[];
  members?: WorkspaceMember[];
  tasks?: WorkspaceTask[];
  sharedNotes?: WorkspaceNote[];
  comments?: WorkspaceComment[];
  activity?: WorkspaceActivity[];
  groupFiles?: WorkspaceFile[];
}

export interface WorkspaceAction {
  action: string;
  id?: string;
  groupId?: string;
  courseId?: string;
  assigneeId?: string;
  title?: string;
  body?: string;
  status?: string;
  inviteCode?: string;
  deadline?: string;
}

export interface AssignmentSync {
  id: string;
  status: Exclude<AssignmentStatus, "OVERDUE">;
  updatedAt: string;
}

export const workspaceStatusLabels = {
  TODO: "Belum dikerjakan",
  IN_PROGRESS: "Sedang dikerjakan",
  SUBMITTED: "Dikumpulkan",
  COMPLETED: "Selesai",
  OVERDUE: "Terlambat",
} as const;

export const workspaceStatuses = [
  "TODO",
  "IN_PROGRESS",
  "SUBMITTED",
  "COMPLETED",
] as const;

export const groupStatuses = ["TODO", "IN_PROGRESS", "COMPLETED"] as const;
