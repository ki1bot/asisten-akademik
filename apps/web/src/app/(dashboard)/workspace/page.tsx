"use client";

import type { User } from "@kampushub/contracts";
import {
  groupStatuses,
  workspaceStatuses,
  workspaceStatusLabels,
  type AccountPreferences,
  type AssignmentSync,
  type PersonalBackup,
  type WorkspaceAction,
  type WorkspaceData,
  type WorkspaceFile,
  type WorkspaceNote,
  type WorkspaceSearchResult,
  type WorkspaceSession,
} from "@kampushub/contracts/workspace";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { api, getRequestError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

const inputClass =
  "w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-sm text-app-text";

const buttonClass =
  "rounded-xl bg-[#173c34] px-4 py-2 text-sm font-bold text-white disabled:opacity-50";

const queueEvent = "kampushub-sync-queue-change";

function subscribeNetwork(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);

  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getNetworkSnapshot() {
  return navigator.onLine;
}

function getServerNetworkSnapshot() {
  return true;
}

function subscribeQueue(callback: () => void) {
  window.addEventListener(queueEvent, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(queueEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

function getQueueSnapshot(key: string): string {
  if (typeof window === "undefined") {
    return "[]";
  }

  try {
    return window.sessionStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function getServerQueueSnapshot() {
  return "[]";
}

function isAssignmentSync(value: unknown): value is AssignmentSync {
  if (!value || typeof value !== "object") {
    return false;
  }

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === "string" &&
    typeof item.updatedAt === "string" &&
    !Number.isNaN(Date.parse(item.updatedAt)) &&
    workspaceStatuses.some((status) => status === item.status)
  );
}

function parseQueue(value: string): AssignmentSync[] {
  try {
    const parsed: unknown = JSON.parse(value);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isAssignmentSync);
  } catch {
    return [];
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-app-border bg-app-surface p-4 sm:p-6">
      <h2 className="text-xl font-bold text-app-text">{title}</h2>
      {children}
    </section>
  );
}

function ActionButton({
  children,
  onClick,
  danger = false,
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type={onClick ? "button" : "submit"}
      onClick={onClick}
      disabled={disabled}
      className={
        danger
          ? "rounded-xl border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 disabled:opacity-50"
          : buttonClass
      }
    >
      {children}
    </button>
  );
}

function Field({
  label,
  name,
  value,
  required = false,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
}) {
  return (
    <label className="grid gap-1 text-sm font-semibold">
      {label}
      <input
        className={inputClass}
        name={name}
        defaultValue={value}
        required={required}
      />
    </label>
  );
}

function Choice({
  label,
  name,
  options,
  required = true,
  value,
}: {
  label: string;
  name: string;
  options: { id: string; name: string }[];
  required?: boolean;
  value?: string;
}) {
  return (
    <label className="grid gap-1 text-sm font-semibold">
      {label}
      <select
        className={inputClass}
        name={name}
        defaultValue={value ?? ""}
        required={required}
      >
        <option value="">Pilih {label.toLowerCase()}</option>

        {options.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Form({
  children,
  submit,
  label,
}: {
  children: ReactNode;
  submit: (data: FormData) => Promise<void>;
  label: string;
}) {
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) {
      return;
    }

    const data = new FormData(event.currentTarget);

    setBusy(true);

    try {
      await submit(data);
    } catch (error) {
      toast.error(getRequestError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3">
      {children}

      <div>
        <ActionButton disabled={busy}>
          {busy ? "Memproses..." : label}
        </ActionButton>
      </div>
    </form>
  );
}

const field = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim();

function NoteForm({
  note,
  onSave,
}: {
  note?: WorkspaceNote;
  onSave: (title: string, body: string) => Promise<void>;
}) {
  return (
    <Form
      label={note ? "Simpan perubahan" : "Tambah catatan"}
      submit={(data) => onSave(field(data, "title"), field(data, "body"))}
    >
      <Field label="Judul" name="title" value={note?.title} required />

      <textarea
        className={inputClass}
        name="body"
        aria-label="Isi catatan"
        placeholder="Isi catatan"
        defaultValue={note?.body}
        rows={4}
        maxLength={20000}
        required
      />
    </Form>
  );
}

async function registerBrowserPush() {
  if (
    !window.isSecureContext ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    throw new Error("Browser push membutuhkan HTTPS atau localhost");
  }

  const { data: config } = await api.get<{
    webEnabled: boolean;
    publicKey: string;
  }>("/push/config");

  if (!config.webEnabled) {
    throw new Error("VAPID belum dikonfigurasi pada backend");
  }

  const permission = await Notification.requestPermission();

  if (permission !== "granted") {
    throw new Error("Izin notifikasi tidak diberikan");
  }

  await navigator.serviceWorker.register("/sw.js");

  const registration = await navigator.serviceWorker.ready;

  const base64 = config.publicKey.replace(/-/g, "+").replace(/_/g, "/");

  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");

  const key = Uint8Array.from(atob(padded), (value) => value.charCodeAt(0));

  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  }

  const value = subscription.toJSON();

  await api.post("/push/devices", {
    kind: "WEB",
    endpoint: subscription.endpoint,
    keys: value.keys,
  });
}

async function disableBrowserPush() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  const registration = await navigator.serviceWorker.getRegistration();

  const subscription = await registration?.pushManager.getSubscription();

  if (subscription) {
    await api.post("/push/unregister", {
      endpoint: subscription.endpoint,
    });

    await subscription.unsubscribe();
  }
}

export default function WorkspacePage() {
  const user = useAuthStore((state) => state.user);

  if (!user) {
    return null;
  }

  return <WorkspaceContent key={user.id} initialUser={user} />;
}

function WorkspaceContent({ initialUser }: { initialUser: User }) {
  const client = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  const clearSession = useAuthStore((state) => state.clearSession);

  const [groupId, setGroupId] = useState("");
  const [search, setSearch] = useState("");
  const [editingNote, setEditingNote] = useState("");
  const [folderId, setFolderId] = useState("");
  const [assignmentBusy, setAssignmentBusy] = useState(false);

  const assignmentLock = useRef(false);

  const queueKey = `kampushub-sync-${initialUser.id}`;

  const online = useSyncExternalStore(
    subscribeNetwork,
    getNetworkSnapshot,
    getServerNetworkSnapshot,
  );

  const readQueue = useCallback(() => getQueueSnapshot(queueKey), [queueKey]);

  const queueSnapshot = useSyncExternalStore(
    subscribeQueue,
    readQueue,
    getServerQueueSnapshot,
  );

  const pending = useMemo(() => parseQueue(queueSnapshot), [queueSnapshot]);

  const workspace = useQuery({
    queryKey: ["workspace", initialUser.id, groupId],
    queryFn: async () =>
      (
        await api.get<WorkspaceData>("/workspace", {
          params: groupId ? { groupId } : undefined,
        })
      ).data,
    refetchInterval: groupId ? 5000 : false,
  });

  const profile = useQuery({
    queryKey: ["workspace-profile", initialUser.id],
    queryFn: async () => (await api.get<User>("/auth/me")).data,
    initialData: initialUser,
  });

  const preferences = useQuery({
    queryKey: ["workspace-preferences", initialUser.id],
    queryFn: async () =>
      (await api.get<AccountPreferences>("/account/preferences")).data,
  });

  const sessions = useQuery({
    queryKey: ["workspace-sessions", initialUser.id],
    queryFn: async () =>
      (await api.get<WorkspaceSession[]>("/auth/sessions")).data,
  });

  const backups = useQuery({
    queryKey: ["workspace-backups", initialUser.id],
    queryFn: async () =>
      (await api.get<PersonalBackup[]>("/workspace/backups")).data,
  });

  const results = useQuery({
    queryKey: ["workspace-search", initialUser.id, search],
    queryFn: async () =>
      (
        await api.get<WorkspaceSearchResult[]>("/workspace/search", {
          params: { q: search.trim() },
        })
      ).data,
    enabled: search.trim().length >= 2,
  });

  const data = workspace.data;
  const currentUser = profile.data;
  const selectedGroup = data?.groups.find((item) => item.id === groupId);

  function saveQueue(items: AssignmentSync[]) {
    if (useAuthStore.getState().user?.id !== initialUser.id) {
      throw new Error("Sesi pengguna telah berubah");
    }

    if (items.length === 0) {
      window.sessionStorage.removeItem(queueKey);
    } else {
      window.sessionStorage.setItem(queueKey, JSON.stringify(items));
    }

    window.dispatchEvent(new Event(queueEvent));
  }

  async function reload() {
    await Promise.all([
      client.invalidateQueries({
        queryKey: ["workspace", initialUser.id],
      }),
      client.invalidateQueries({
        queryKey: ["workspace-backups", initialUser.id],
      }),
    ]);
  }

  async function perform(action: WorkspaceAction) {
    const response = await api.post<{
      groupId?: string;
    }>("/workspace/actions", action);

    if (response.data.groupId) {
      setGroupId(response.data.groupId);
    }

    if (action.action === "group.leave" || action.action === "group.delete") {
      setGroupId("");
    }

    if (action.action === "folder.delete" && action.id === folderId) {
      setFolderId("");
    }

    await reload();

    toast.success("Perubahan berhasil disimpan");
  }

  async function run(operation: () => Promise<void>) {
    try {
      await operation();
    } catch (error) {
      toast.error(getRequestError(error));
    }
  }

  function remove(action: WorkspaceAction) {
    if (window.confirm("Hapus data ini?")) {
      void run(() => perform(action));
    }
  }

  async function upload(form: FormData, kind: string) {
    const file = form.get("file");

    if (!(file instanceof File) || file.size === 0) {
      throw new Error("Pilih file terlebih dahulu");
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new Error("File maksimal 10 MB");
    }

    form.set("kind", kind);

    if (kind === "group") {
      form.set("groupId", groupId);
    }

    await api.post("/workspace/files", form, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
      timeout: 60000,
    });

    await reload();

    toast.success("File berhasil diunggah");
  }

  async function download(file: WorkspaceFile) {
    const response = await api.get<Blob>(`/workspace/files/${file.id}`, {
      responseType: "blob",
      timeout: 60000,
    });

    if (!(response.data instanceof Blob)) {
      throw new Error("Respons file tidak valid");
    }

    const url = URL.createObjectURL(response.data);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = file.name;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function withAssignmentLock(operation: () => Promise<void>) {
    if (assignmentLock.current) {
      return;
    }

    assignmentLock.current = true;
    setAssignmentBusy(true);

    try {
      await operation();
    } finally {
      assignmentLock.current = false;
      setAssignmentBusy(false);
    }
  }

  function enqueueAssignment(item: AssignmentSync) {
    const currentQueue = parseQueue(getQueueSnapshot(queueKey));

    const previous = currentQueue.find((entry) => entry.id === item.id);

    saveQueue([
      ...currentQueue.filter((entry) => entry.id !== item.id),
      {
        ...item,
        updatedAt: previous?.updatedAt ?? item.updatedAt,
      },
    ]);

    toast.success("Perubahan disimpan dalam antrean sinkronisasi");
  }

  async function syncQueue() {
    await withAssignmentLock(async () => {
      if (!navigator.onLine) {
        throw new Error("Perangkat sedang offline");
      }

      const items = parseQueue(getQueueSnapshot(queueKey));

      if (items.length === 0) {
        return;
      }

      let remaining = [...items];

      for (const item of items) {
        await api.patch("/workspace/sync-assignment", item);

        remaining = remaining.filter((entry) => entry.id !== item.id);

        saveQueue(remaining);
      }

      await reload();

      toast.success("Sinkronisasi berhasil");
    });
  }

  async function changeStatus(item: AssignmentSync) {
    await withAssignmentLock(async () => {
      const currentQueue = parseQueue(getQueueSnapshot(queueKey));

      if (
        !navigator.onLine ||
        currentQueue.some((entry) => entry.id === item.id)
      ) {
        enqueueAssignment(item);
        return;
      }

      try {
        await api.patch("/workspace/sync-assignment", item);
      } catch (error) {
        if (isAxiosError(error) && !error.response) {
          enqueueAssignment(item);
          return;
        }

        throw error;
      }

      await reload();
    });
  }

  async function updatePreferences(changes: Partial<AccountPreferences>) {
    if (!preferences.data) {
      return;
    }

    await api.patch("/account/preferences", {
      ...preferences.data,
      ...changes,
    });

    await preferences.refetch();
  }

  async function logoutAll() {
    if (!window.confirm("Hentikan seluruh sesi?")) {
      return;
    }

    await api.post("/auth/logout-all");

    try {
      window.sessionStorage.removeItem(queueKey);
    } finally {
      clearSession();
      client.clear();
      window.location.href = "/login";
    }
  }

  async function createBackup() {
    await api.post("/workspace/backups", {}, { timeout: 60000 });

    await backups.refetch();

    toast.success("Backup berhasil dibuat");
  }

  async function restoreBackup(id: string) {
    if (
      !window.confirm(
        "Restore akan mengganti data akademik pribadi saat ini. Lanjutkan?",
      )
    ) {
      return;
    }

    await withAssignmentLock(async () => {
      await api.post(
        `/workspace/backups/${id}/restore`,
        { confirm: true },
        { timeout: 60000 },
      );

      saveQueue([]);

      await client.invalidateQueries();

      toast.success("Backup berhasil dipulihkan");
    });
  }

  async function deleteBackup(id: string) {
    if (!window.confirm("Hapus backup ini?")) {
      return;
    }

    await api.delete(`/workspace/backups/${id}`);

    await backups.refetch();

    toast.success("Backup berhasil dihapus");
  }

  function fileList(files: WorkspaceFile[], group = "") {
    return (
      <div className="divide-y divide-app-border">
        {files.map((file) => (
          <div
            key={file.id}
            className="flex flex-wrap items-center justify-between gap-3 py-3"
          >
            <div className="min-w-0 break-all">
              <p className="font-bold">{file.title ?? file.name}</p>

              <p className="text-sm text-app-muted">{file.name}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <ActionButton onClick={() => void run(() => download(file))}>
                Unduh
              </ActionButton>

              {(!group ||
                file.userId === initialUser.id ||
                selectedGroup?.role === "OWNER") && (
                <ActionButton
                  danger
                  onClick={() =>
                    remove({
                      action: "file.delete",
                      id: file.id,
                      groupId: group,
                    })
                  }
                >
                  Hapus
                </ActionButton>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  function noteList(notes: WorkspaceNote[], group = "") {
    return notes.map((note) => {
      const canManage =
        !group ||
        note.userId === initialUser.id ||
        selectedGroup?.role === "OWNER";

      return (
        <article
          key={note.id}
          className="space-y-3 border-t border-app-border pt-4"
        >
          {editingNote === note.id && canManage ? (
            <>
              <NoteForm
                note={note}
                onSave={async (title, body) => {
                  await perform({
                    action: "note.update",
                    id: note.id,
                    ...(group ? { groupId: group } : {}),
                    title,
                    body,
                  });

                  setEditingNote("");
                }}
              />

              <ActionButton onClick={() => setEditingNote("")}>
                Batal
              </ActionButton>
            </>
          ) : (
            <>
              <h3 className="font-bold">{note.title}</h3>

              <p className="whitespace-pre-wrap break-words text-sm">
                {note.body}
              </p>

              {canManage && (
                <div className="flex gap-2">
                  <ActionButton onClick={() => setEditingNote(note.id)}>
                    Edit
                  </ActionButton>

                  <ActionButton
                    danger
                    onClick={() =>
                      remove({
                        action: "note.delete",
                        id: note.id,
                        ...(group ? { groupId: group } : {}),
                      })
                    }
                  >
                    Hapus
                  </ActionButton>
                </div>
              )}
            </>
          )}
        </article>
      );
    });
  }

  return (
    <div className="space-y-6 text-app-text">
      <div>
        <h1 className="text-3xl font-bold">Workspace</h1>

        <p className="mt-1 text-sm text-app-muted">
          Kelola akun, materi, catatan, kelompok, dan data akademik.
        </p>
      </div>

      <Section title="Pencarian">
        <input
          className={inputClass}
          value={search}
          maxLength={100}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari mata kuliah, tugas, ujian atau catatan"
        />

        {results.data?.map((item) => (
          <div
            key={`${item.kind}-${item.id}`}
            className="flex justify-between border-b border-app-border py-2"
          >
            <span>{item.title}</span>

            <span className="text-sm text-app-muted">{item.kind}</span>
          </div>
        ))}
      </Section>

      <Section title="Profil">
        <p className="text-sm">{currentUser.email}</p>

        <Form
          label="Simpan profil"
          submit={async (form) => {
            const response = await api.patch<User>("/account/profile", {
              name: field(form, "name"),
              studentId: field(form, "studentId"),
              university: field(form, "university"),
              faculty: field(form, "faculty"),
              major: field(form, "major"),
              timezone: field(form, "timezone"),
            });

            setUser(response.data);

            await client.invalidateQueries({
              queryKey: ["workspace-profile", initialUser.id],
            });

            toast.success("Profil diperbarui");
          }}
        >
          <Field
            label="Nama"
            name="name"
            value={currentUser.profile?.name}
            required
          />

          <Field
            label="NPM"
            name="studentId"
            value={currentUser.profile?.studentId ?? ""}
          />

          <Field
            label="Universitas"
            name="university"
            value={currentUser.profile?.university ?? ""}
          />

          <Field
            label="Fakultas"
            name="faculty"
            value={currentUser.profile?.faculty ?? ""}
          />

          <Field
            label="Program studi"
            name="major"
            value={currentUser.profile?.major ?? ""}
          />

          <Field
            label="Zona waktu"
            name="timezone"
            value={currentUser.profile?.timezone ?? "Asia/Jakarta"}
            required
          />
        </Form>

        <p className="text-sm font-semibold">
          {currentUser.emailVerifiedAt
            ? "Email terverifikasi"
            : "Email belum terverifikasi"}
        </p>

        {!currentUser.emailVerifiedAt && (
          <>
            <ActionButton
              onClick={() =>
                void run(async () => {
                  const response = await api.post<{
                    message: string;
                    verificationToken?: string;
                  }>("/account/verification");

                  toast.success(response.data.message);

                  if (response.data.verificationToken) {
                    window.prompt(
                      "Token pengujian development",
                      response.data.verificationToken,
                    );
                  }
                })
              }
            >
              Kirim ulang token
            </ActionButton>

            <Form
              label="Verifikasi email"
              submit={async (form) => {
                await api.post("/auth/verify-email", {
                  token: field(form, "token"),
                });

                const response = await profile.refetch();

                if (response.data) {
                  setUser(response.data);
                }

                toast.success("Email terverifikasi");
              }}
            >
              <Field label="Token verifikasi" name="token" required />
            </Form>
          </>
        )}
      </Section>

      <Section title="Pengaturan dan notifikasi">
        {preferences.data && (
          <>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={preferences.data.emailReminder}
                onChange={(event) =>
                  void run(() =>
                    updatePreferences({
                      emailReminder: event.target.checked,
                    }),
                  )
                }
              />
              Pengingat melalui email
            </label>

            <label className="grid gap-2">
              Tema
              <select
                className={inputClass}
                value={preferences.data.theme}
                onChange={(event) => {
                  const theme = event.target.value;

                  if (theme === "light" || theme === "dark") {
                    void run(() => updatePreferences({ theme }));
                  }
                }}
              >
                <option value="light">Terang</option>

                <option value="dark">Gelap</option>
              </select>
            </label>
          </>
        )}

        <div className="flex flex-wrap gap-2">
          <ActionButton
            onClick={() =>
              void run(async () => {
                await registerBrowserPush();

                toast.success("Browser push diaktifkan");
              })
            }
          >
            Aktifkan browser push
          </ActionButton>

          <ActionButton
            onClick={() =>
              void run(async () => {
                await disableBrowserPush();

                toast.success("Browser push dinonaktifkan");
              })
            }
          >
            Nonaktifkan browser push
          </ActionButton>
        </div>
      </Section>

      <Section title="Perangkat dan sesi">
        {sessions.data?.map((session) => (
          <div
            key={session.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border py-3"
          >
            <div>
              <p className="font-bold">{session.deviceName ?? "Perangkat"}</p>

              <p className="text-sm text-app-muted">
                {session.ipAddress ?? "-"} ·{" "}
                {new Date(session.lastUsedAt).toLocaleString("id-ID")}
              </p>
            </div>

            <ActionButton
              danger
              onClick={() =>
                void run(async () => {
                  await api.delete(`/auth/sessions/${session.id}`);

                  await sessions.refetch();
                })
              }
            >
              Hentikan sesi
            </ActionButton>
          </div>
        ))}

        <ActionButton danger onClick={() => void run(logoutAll)}>
          Keluar dari semua perangkat
        </ActionButton>
      </Section>

      {workspace.isError && (
        <p className="rounded-xl border border-red-300 p-4 text-red-600">
          {getRequestError(workspace.error)}{" "}
          <button type="button" onClick={() => void workspace.refetch()}>
            Coba lagi
          </button>
        </p>
      )}

      {workspace.isLoading && <p>Memuat data akademik...</p>}

      {data && (
        <>
          <Section title="Folder dan materi">
            <Form
              label="Tambah folder"
              submit={(form) =>
                perform({
                  action: "folder.create",
                  title: field(form, "name"),
                })
              }
            >
              <Field label="Nama folder" name="name" required />
            </Form>

            <div className="flex flex-wrap gap-2">
              <ActionButton onClick={() => setFolderId("")}>
                Semua materi
              </ActionButton>

              {data.folders.map((folder) => (
                <div key={folder.id} className="flex gap-1">
                  <ActionButton onClick={() => setFolderId(folder.id)}>
                    {folder.name}
                  </ActionButton>

                  <ActionButton
                    danger
                    onClick={() =>
                      remove({
                        action: "folder.delete",
                        id: folder.id,
                      })
                    }
                  >
                    Hapus
                  </ActionButton>
                </div>
              ))}
            </div>

            <Form
              label="Unggah materi"
              submit={(form) => upload(form, "material")}
            >
              <Choice
                label="Mata kuliah"
                name="courseId"
                options={data.courses}
              />

              <Choice
                label="Folder"
                name="folderId"
                options={data.folders}
                required={false}
              />

              <Field label="Judul" name="title" required />

              <input className={inputClass} type="file" name="file" required />
            </Form>

            {fileList(
              data.materials.filter(
                (item) => !folderId || item.folderId === folderId,
              ),
            )}
          </Section>

          <Section title="Lampiran tugas">
            <Form
              label="Unggah lampiran"
              submit={(form) => upload(form, "assignment")}
            >
              <Choice
                label="Tugas"
                name="assignmentId"
                options={data.assignments.map((item) => ({
                  id: item.id,
                  name: item.title,
                }))}
              />

              <input className={inputClass} type="file" name="file" required />
            </Form>

            {fileList(data.attachments)}
          </Section>

          <Section title="Catatan pribadi">
            <Form
              label="Tambah catatan"
              submit={(form) =>
                perform({
                  action: "note.create",
                  courseId: field(form, "courseId"),
                  title: field(form, "title"),
                  body: field(form, "body"),
                })
              }
            >
              <Choice
                label="Mata kuliah"
                name="courseId"
                options={data.courses}
              />

              <Field label="Judul" name="title" required />

              <textarea
                className={inputClass}
                name="body"
                placeholder="Isi catatan"
                rows={4}
                maxLength={20000}
                required
              />
            </Form>

            {noteList(data.notes)}
          </Section>

          <Section title="Kelompok belajar">
            <Form
              label="Buat kelompok"
              submit={(form) =>
                perform({
                  action: "group.create",
                  title: field(form, "name"),
                })
              }
            >
              <Field name="name" label="Nama kelompok" required />
            </Form>

            <Form
              label="Gabung kelompok"
              submit={(form) =>
                perform({
                  action: "group.join",
                  inviteCode: field(form, "inviteCode"),
                })
              }
            >
              <Field name="inviteCode" label="Kode undangan" required />
            </Form>

            <div className="flex flex-wrap gap-2">
              {data.groups.map((group) => (
                <ActionButton
                  key={group.id}
                  onClick={() => {
                    setGroupId(group.id);
                    setEditingNote("");
                  }}
                >
                  {group.name}
                </ActionButton>
              ))}
            </div>

            {selectedGroup && (
              <div className="space-y-5 border-t border-app-border pt-5">
                <h3 className="text-lg font-bold">{selectedGroup.name}</h3>

                {selectedGroup.role === "OWNER" ? (
                  <>
                    <p className="break-all text-sm">
                      Kode undangan: {selectedGroup.inviteCode}
                    </p>

                    <div className="flex flex-wrap gap-2">
                      <ActionButton
                        onClick={() =>
                          void run(() =>
                            perform({
                              action: "group.rotate",
                              groupId,
                            }),
                          )
                        }
                      >
                        Perbarui kode undangan
                      </ActionButton>

                      <ActionButton
                        danger
                        onClick={() =>
                          remove({
                            action: "group.delete",
                            groupId,
                          })
                        }
                      >
                        Hapus kelompok
                      </ActionButton>
                    </div>
                  </>
                ) : (
                  <ActionButton
                    danger
                    onClick={() =>
                      remove({
                        action: "group.leave",
                        groupId,
                      })
                    }
                  >
                    Keluar kelompok
                  </ActionButton>
                )}

                <h4 className="font-bold">Anggota</h4>

                {data.members?.map((member) => (
                  <div
                    key={member.userId}
                    className="flex items-center justify-between gap-3"
                  >
                    <span>
                      {member.name} ({member.role})
                    </span>

                    {selectedGroup.role === "OWNER" &&
                      member.role !== "OWNER" && (
                        <ActionButton
                          danger
                          onClick={() =>
                            remove({
                              action: "group.remove",
                              groupId,
                              assigneeId: member.userId,
                            })
                          }
                        >
                          Keluarkan
                        </ActionButton>
                      )}
                  </div>
                ))}

                <h4 className="font-bold">Tugas kelompok</h4>

                {selectedGroup.role === "OWNER" && (
                  <Form
                    label="Tambahkan tugas"
                    submit={(form) =>
                      perform({
                        action: "task.create",
                        groupId,
                        title: field(form, "title"),
                        assigneeId: field(form, "assigneeId"),
                        deadline: field(form, "deadline"),
                      })
                    }
                  >
                    <Field label="Judul tugas" name="title" required />

                    <Choice
                      label="Penanggung jawab"
                      name="assigneeId"
                      options={(data.members ?? []).map((member) => ({
                        id: member.userId,
                        name: member.name,
                      }))}
                    />

                    <input type="date" name="deadline" className={inputClass} />
                  </Form>
                )}

                {data.tasks?.map((task) => (
                  <div
                    key={task.id}
                    className="space-y-2 rounded-xl border border-app-border p-3"
                  >
                    <p className="font-bold">{task.title}</p>

                    <p className="text-sm">
                      {data.members?.find(
                        (member) => member.userId === task.assigneeId,
                      )?.name ?? "Belum ditugaskan"}
                    </p>

                    <select
                      className={inputClass}
                      value={task.status}
                      disabled={
                        selectedGroup.role !== "OWNER" &&
                        task.assigneeId !== initialUser.id
                      }
                      onChange={(event) => {
                        const status = event.target.value;

                        void run(() =>
                          perform({
                            action: "task.status",
                            id: task.id,
                            groupId,
                            status,
                          }),
                        );
                      }}
                    >
                      {groupStatuses.map((status) => (
                        <option key={status} value={status}>
                          {workspaceStatusLabels[status]}
                        </option>
                      ))}
                    </select>

                    {selectedGroup.role === "OWNER" && (
                      <>
                        <Form
                          label="Ubah penanggung jawab"
                          submit={(form) =>
                            perform({
                              action: "task.assign",
                              id: task.id,
                              groupId,
                              assigneeId: field(form, "assigneeId"),
                            })
                          }
                        >
                          <Choice
                            label="Anggota"
                            name="assigneeId"
                            options={(data.members ?? []).map((member) => ({
                              id: member.userId,
                              name: member.name,
                            }))}
                            value={task.assigneeId ?? ""}
                          />
                        </Form>

                        <ActionButton
                          danger
                          onClick={() =>
                            remove({
                              action: "task.delete",
                              id: task.id,
                              groupId,
                            })
                          }
                        >
                          Hapus tugas
                        </ActionButton>
                      </>
                    )}
                  </div>
                ))}

                <h4 className="font-bold">Catatan bersama</h4>

                <NoteForm
                  onSave={(title, body) =>
                    perform({
                      action: "note.create",
                      groupId,
                      title,
                      body,
                    })
                  }
                />

                {noteList(data.sharedNotes ?? [], groupId)}

                <h4 className="font-bold">Lampiran kelompok</h4>

                <Form
                  label="Unggah file"
                  submit={(form) => upload(form, "group")}
                >
                  <input
                    className={inputClass}
                    type="file"
                    name="file"
                    required
                  />
                </Form>

                {fileList(data.groupFiles ?? [], groupId)}

                <h4 className="font-bold">Diskusi</h4>

                <Form
                  label="Kirim komentar"
                  submit={(form) =>
                    perform({
                      action: "comment.create",
                      groupId,
                      body: field(form, "body"),
                    })
                  }
                >
                  <textarea
                    name="body"
                    className={inputClass}
                    placeholder="Tulis komentar"
                    required
                    maxLength={4000}
                  />
                </Form>

                {data.comments?.map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-xl bg-app-surface-muted p-3"
                  >
                    <p className="font-bold">{comment.name}</p>

                    <p className="whitespace-pre-wrap">{comment.body}</p>
                  </div>
                ))}

                <h4 className="font-bold">Aktivitas kelompok</h4>

                {data.activity?.map((activity) => (
                  <p key={activity.id} className="text-sm text-app-muted">
                    {activity.name} — {activity.action}
                  </p>
                ))}
              </div>
            )}
          </Section>

          <Section title="Sinkronisasi tugas">
            <p className="text-sm">
              {online ? "Terhubung" : "Offline"} · {pending.length} perubahan
              tertunda
            </p>

            {data.assignments.map((item) => (
              <div key={item.id} className="grid gap-2 sm:grid-cols-2">
                <span>{item.title}</span>

                <select
                  className={inputClass}
                  disabled={assignmentBusy}
                  value={
                    pending.find((entry) => entry.id === item.id)?.status ??
                    item.status
                  }
                  onChange={(event) => {
                    const status = event.target
                      .value as AssignmentSync["status"];

                    void run(() =>
                      changeStatus({
                        id: item.id,
                        updatedAt: item.updatedAt,
                        status,
                      }),
                    );
                  }}
                >
                  {item.status === "OVERDUE" && (
                    <option value="OVERDUE" disabled>
                      Terlambat
                    </option>
                  )}

                  {workspaceStatuses.map((status) => (
                    <option key={status} value={status}>
                      {workspaceStatusLabels[status]}
                    </option>
                  ))}
                </select>
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              <ActionButton
                disabled={!online || pending.length === 0 || assignmentBusy}
                onClick={() => void run(syncQueue)}
              >
                {assignmentBusy ? "Memproses..." : "Sinkronkan perubahan"}
              </ActionButton>

              <ActionButton
                danger
                disabled={pending.length === 0 || assignmentBusy}
                onClick={() => {
                  if (window.confirm("Buang semua perubahan tertunda?")) {
                    void run(async () => {
                      await withAssignmentLock(async () => {
                        saveQueue([]);
                      });
                    });
                  }
                }}
              >
                Buang antrean
              </ActionButton>
            </div>
          </Section>
        </>
      )}

      <Section title="Backup data akademik">
        <p className="text-sm text-app-muted">
          Maksimal tiga snapshot pribadi.
        </p>

        <ActionButton onClick={() => void run(createBackup)}>
          Buat backup
        </ActionButton>

        {backups.data?.map((backup) => (
          <div
            key={backup.id}
            className="flex flex-wrap justify-between gap-3 border-t border-app-border pt-3"
          >
            <p>{backup.createdAt}</p>

            <div className="flex gap-2">
              <ActionButton
                disabled={assignmentBusy}
                onClick={() => void run(() => restoreBackup(backup.id))}
              >
                Restore
              </ActionButton>

              <ActionButton
                danger
                onClick={() => void run(() => deleteBackup(backup.id))}
              >
                Hapus
              </ActionButton>
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}
