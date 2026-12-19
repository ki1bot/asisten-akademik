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
  type WorkspaceSearchResult,
  type WorkspaceSession,
} from "@kampushub/contracts/workspace";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Screen } from "@/components/screen";
import { api, getRequestError } from "@/lib/api";
import {
  getStoredValue,
  setStoredValue,
  removeStoredValue,
} from "@/lib/storage";
import {
  clearWorkspaceLocalReminders,
  disableRemotePush,
  enableRemotePush,
  syncWorkspaceLocalReminders,
} from "@/lib/workspace-notifications";
import {
  openMobileWorkspaceFile,
  uploadMobileWorkspaceFile,
} from "@/lib/workspace-files";
import { useAuthStore } from "@/stores/auth-store";

type Palette = {
  surface: string;
  muted: string;
  text: string;
  border: string;
};

const light: Palette = {
  surface: "#ffffff",
  muted: "#edf1ec",
  text: "#1d2c26",
  border: "#dce3dc",
};

const dark: Palette = {
  surface: "#20332b",
  muted: "#2a4036",
  text: "#edf5ef",
  border: "#385046",
};

type Option = {
  id: string;
  name: string;
};

type FormField = {
  name: string;
  label: string;
  initial?: string;
  options?: Option[];
  required?: boolean;
  multiline?: boolean;
};

function notify(message: string) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.alert(message);
    return;
  }

  Alert.alert("KampusHub", message);
}

function confirm(message: string, execute: () => void) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.confirm(message)) {
      execute();
    }
    return;
  }

  Alert.alert("Konfirmasi", message, [
    { text: "Batal", style: "cancel" },
    {
      text: "Lanjutkan",
      style: "destructive",
      onPress: execute,
    },
  ]);
}

function Section({
  title,
  palette,
  children,
}: {
  title: string;
  palette: Palette;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        styles.section,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Button({
  label,
  onPress,
  danger = false,
  active = true,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: danger ? "#a84c43" : active ? "#173c34" : "#e2e9e3",
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.buttonLabel,
          {
            color: danger || active ? "#ffffff" : "#173c34",
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MobileForm({
  fields,
  palette,
  label,
  submit,
}: {
  fields: FormField[];
  palette: Palette;
  label: string;
  submit: (values: Record<string, string>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map((field) => [field.name, field.initial ?? ""]),
    ),
  );

  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;

    for (const field of fields) {
      if (field.required && !values[field.name]?.trim()) {
        notify(`${field.label} wajib diisi`);
        return;
      }
    }

    setBusy(true);

    try {
      await submit(values);
    } catch (error) {
      notify(getRequestError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      {fields.map((field) => (
        <View key={field.name} style={styles.field}>
          <Text style={[styles.label, { color: palette.text }]}>
            {field.label}
          </Text>

          {field.options ? (
            <View style={styles.buttons}>
              {!field.required && (
                <Button
                  label="Tidak dipilih"
                  active={!values[field.name]}
                  onPress={() =>
                    setValues((previous) => ({
                      ...previous,
                      [field.name]: "",
                    }))
                  }
                />
              )}

              {field.options.map((option) => (
                <Button
                  key={option.id}
                  label={option.name}
                  active={values[field.name] === option.id}
                  onPress={() =>
                    setValues((previous) => ({
                      ...previous,
                      [field.name]: option.id,
                    }))
                  }
                />
              ))}
            </View>
          ) : (
            <TextInput
              accessibilityLabel={field.label}
              placeholder={field.label}
              placeholderTextColor="#87928c"
              value={values[field.name] ?? ""}
              multiline={field.multiline}
              onChangeText={(value) =>
                setValues((previous) => ({
                  ...previous,
                  [field.name]: value,
                }))
              }
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surface,
                  minHeight: field.multiline ? 100 : 44,
                  textAlignVertical: field.multiline ? "top" : "center",
                },
              ]}
            />
          )}
        </View>
      ))}

      <Button
        label={busy ? "Memproses..." : label}
        disabled={busy}
        onPress={() => void save()}
      />
    </View>
  );
}

export default function WorkspaceScreen() {
  const user = useAuthStore((state) => state.user);

  if (!user) {
    return null;
  }

  return <WorkspaceContent key={user.id} initialUser={user} />;
}

function WorkspaceContent({ initialUser }: { initialUser: User }) {
  const router = useRouter();
  const client = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  const clearSession = useAuthStore((state) => state.clearSession);

  const [groupId, setGroupId] = useState("");
  const [query, setQuery] = useState("");
  const [editingNote, setEditingNote] = useState("");
  const [folderId, setFolderId] = useState("");
  const [pending, setPending] = useState<AssignmentSync[]>([]);
  const syncBusy = useRef(false);

  const queueKey = `kampushub-sync-${initialUser.id}`;

  useEffect(() => {
    let mounted = true;

    void getStoredValue(queueKey)
      .then((value) => {
        if (mounted && value) {
          setPending(JSON.parse(value) as AssignmentSync[]);
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, [queueKey]);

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

  const preferences = useQuery({
    queryKey: ["workspace-preferences", initialUser.id],
    queryFn: async () =>
      (await api.get<AccountPreferences>("/account/preferences")).data,
  });

  const profile = useQuery({
    queryKey: ["workspace-profile", initialUser.id],
    queryFn: async () => (await api.get<User>("/auth/me")).data,
    initialData: initialUser,
  });

  const backups = useQuery({
    queryKey: ["workspace-backups", initialUser.id],
    queryFn: async () =>
      (await api.get<PersonalBackup[]>("/workspace/backups")).data,
  });

  const sessions = useQuery({
    queryKey: ["workspace-sessions", initialUser.id],
    queryFn: async () =>
      (await api.get<WorkspaceSession[]>("/auth/sessions")).data,
  });

  const search = useQuery({
    queryKey: ["workspace-search", initialUser.id, query],
    queryFn: async () =>
      (
        await api.get<WorkspaceSearchResult[]>("/workspace/search", {
          params: { q: query },
        })
      ).data,
    enabled: query.trim().length >= 2,
  });

  const palette = preferences.data?.theme === "dark" ? dark : light;

  const data = workspace.data;
  const current = profile.data;

  const selectedGroup = data?.groups.find((group) => group.id === groupId);

  function body(value: string) {
    return <Text style={[styles.body, { color: palette.text }]}>{value}</Text>;
  }

  async function reload() {
    await client.invalidateQueries({
      queryKey: ["workspace", initialUser.id],
    });
  }

  async function action(payload: WorkspaceAction) {
    const response = await api.post<{
      groupId?: string;
    }>("/workspace/actions", payload);

    if (response.data.groupId) {
      setGroupId(response.data.groupId);
    }

    if (payload.action === "group.delete" || payload.action === "group.leave") {
      setGroupId("");
    }

    await reload();

    notify("Perubahan berhasil disimpan");
  }

  async function run(operation: () => Promise<void>) {
    try {
      await operation();
    } catch (error) {
      notify(getRequestError(error));
    }
  }

  function remove(payload: WorkspaceAction) {
    confirm(
      "Apakah Anda yakin ingin menghapus atau mengeluarkan data ini?",
      () => void run(() => action(payload)),
    );
  }

  async function upload(values: Record<string, string>, kind: string) {
    const uploaded = await uploadMobileWorkspaceFile({
      ...values,
      kind,
      ...(kind === "group" ? { groupId } : {}),
    });

    if (uploaded) {
      await reload();
      notify("File berhasil diunggah");
    }
  }

  async function saveQueue(items: AssignmentSync[]) {
    if (items.length > 10) {
      throw new Error(
        "Maksimal 10 perubahan offline. Sinkronkan terlebih dahulu.",
      );
    }

    if (items.length === 0) {
      await removeStoredValue(queueKey);
    } else {
      await setStoredValue(queueKey, JSON.stringify(items));
    }

    setPending(items);
  }

  async function updateAssignment(item: AssignmentSync) {
    if (syncBusy.current) {
      return;
    }

    try {
      await api.patch("/workspace/sync-assignment", item);
      await reload();
    } catch (error) {
      if (!isAxiosError(error) || error.response) {
        throw error;
      }

      await saveQueue([
        ...pending.filter((entry) => entry.id !== item.id),
        item,
      ]);

      notify("Perubahan disimpan dalam antrean offline");
    }
  }

  async function synchronize() {
    if (syncBusy.current) return;

    syncBusy.current = true;

    try {
      let remaining = [...pending];

      for (const item of pending) {
        await api.patch("/workspace/sync-assignment", item);

        remaining = remaining.filter((entry) => entry.id !== item.id);

        await saveQueue(remaining);
      }

      await reload();
      notify("Sinkronisasi berhasil");
    } finally {
      syncBusy.current = false;
    }
  }

  function files(items: WorkspaceFile[], group = "") {
    return items.map((file) => (
      <View key={file.id} style={[styles.row, { borderColor: palette.border }]}>
        {body(file.title ?? file.name)}

        <View style={styles.buttons}>
          <Button
            label="Buka file"
            onPress={() => void run(() => openMobileWorkspaceFile(file))}
          />

          {(!group ||
            file.userId === initialUser.id ||
            selectedGroup?.role === "OWNER") && (
            <Button
              label="Hapus"
              danger
              onPress={() =>
                remove({
                  action: "file.delete",
                  id: file.id,
                  groupId: group,
                })
              }
            />
          )}
        </View>
      </View>
    ));
  }

  return (
    <Screen
      refreshing={workspace.isRefetching}
      onRefresh={() => void workspace.refetch()}
    >
      <View style={styles.container}>
        <Text style={styles.heading}>Workspace</Text>

        <Section title="Pencarian" palette={palette}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Cari data akademik"
            placeholderTextColor="#87928c"
            style={[
              styles.input,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          {search.data?.map((item) => (
            <View key={`${item.kind}-${item.id}`}>
              {body(`${item.title} — ${item.kind}`)}
            </View>
          ))}
        </Section>

        <Section title="Profil" palette={palette}>
          {body(current.email)}

          <MobileForm
            label="Simpan profil"
            palette={palette}
            fields={[
              {
                name: "name",
                label: "Nama",
                initial: current.profile?.name,
                required: true,
              },
              {
                name: "studentId",
                label: "NPM",
                initial: current.profile?.studentId ?? "",
              },
              {
                name: "university",
                label: "Universitas",
                initial: current.profile?.university ?? "",
              },
              {
                name: "faculty",
                label: "Fakultas",
                initial: current.profile?.faculty ?? "",
              },
              {
                name: "major",
                label: "Program studi",
                initial: current.profile?.major ?? "",
              },
              {
                name: "timezone",
                label: "Zona waktu",
                initial: current.profile?.timezone ?? "Asia/Jakarta",
                required: true,
              },
            ]}
            submit={async (values) => {
              const response = await api.patch<User>(
                "/account/profile",
                values,
              );

              await setUser(response.data);
              await profile.refetch();

              notify("Profil disimpan");
            }}
          />

          {body(
            current.emailVerifiedAt
              ? "Email terverifikasi"
              : "Email belum terverifikasi",
          )}

          {!current.emailVerifiedAt && (
            <>
              <Button
                label="Kirim ulang token verifikasi"
                onPress={() =>
                  void run(async () => {
                    const response = await api.post<{
                      message: string;
                      verificationToken?: string;
                    }>("/account/verification");

                    notify(
                      response.data.verificationToken ?? response.data.message,
                    );
                  })
                }
              />

              <MobileForm
                palette={palette}
                label="Verifikasi email"
                fields={[
                  {
                    name: "token",
                    label: "Token verifikasi",
                    required: true,
                  },
                ]}
                submit={async (values) => {
                  await api.post("/auth/verify-email", values);
                  await profile.refetch();
                  notify("Email berhasil diverifikasi");
                }}
              />
            </>
          )}
        </Section>

        <Section title="Tema dan notifikasi" palette={palette}>
          {preferences.data && (
            <>
              <MobileForm
                key={`${preferences.data.theme}-${preferences.data.emailReminder}`}
                label="Simpan pengaturan"
                palette={palette}
                fields={[
                  {
                    name: "theme",
                    label: "Tema",
                    initial: preferences.data.theme,
                    options: [
                      { id: "light", name: "Terang" },
                      { id: "dark", name: "Gelap" },
                    ],
                    required: true,
                  },
                  {
                    name: "emailReminder",
                    label: "Pengingat email",
                    initial: String(preferences.data.emailReminder),
                    options: [
                      { id: "true", name: "Aktif" },
                      { id: "false", name: "Nonaktif" },
                    ],
                    required: true,
                  },
                ]}
                submit={async (values) => {
                  await api.patch("/account/preferences", {
                    theme: values.theme,
                    emailReminder: values.emailReminder === "true",
                  });

                  await preferences.refetch();
                  notify("Pengaturan disimpan");
                }}
              />
            </>
          )}

          <Button
            label="Aktifkan Expo push"
            onPress={() =>
              void run(async () => {
                await enableRemotePush();
                await clearWorkspaceLocalReminders();
                notify("Expo push diaktifkan");
              })
            }
          />

          <Button
            label="Nonaktifkan Expo push"
            onPress={() =>
              void run(async () => {
                await disableRemotePush();
                notify("Expo push dinonaktifkan");
              })
            }
          />

          <Button
            label="Sinkronkan pengingat lokal"
            onPress={() =>
              void run(async () => {
                await disableRemotePush();
                const count = await syncWorkspaceLocalReminders();

                notify(`${count} pengingat lokal dijadwalkan`);
              })
            }
          />

          <Button
            label="Hapus pengingat lokal"
            onPress={() =>
              void run(async () => {
                await clearWorkspaceLocalReminders();
                notify("Pengingat lokal dihapus");
              })
            }
          />
        </Section>

        <Section title="Sesi perangkat" palette={palette}>
          {sessions.data?.map((session) => (
            <View key={session.id} style={styles.form}>
              {body(session.deviceName ?? "Perangkat")}
              {body(session.ipAddress ?? "-")}
              <Button
                label="Hentikan sesi"
                danger
                onPress={() =>
                  confirm(
                    "Hentikan sesi perangkat ini?",
                    () =>
                      void run(async () => {
                        await api.delete(`/auth/sessions/${session.id}`);
                        await sessions.refetch();
                      }),
                  )
                }
              />
            </View>
          ))}

          <Button
            label="Keluar dari semua perangkat"
            danger
            onPress={() =>
              confirm(
                "Hentikan seluruh sesi?",
                () =>
                  void run(async () => {
                    await api.post("/auth/logout-all");
                    await clearWorkspaceLocalReminders();
                    await saveQueue([]);
                    await clearSession();
                    client.clear();
                    router.replace("/login");
                  }),
              )
            }
          />
        </Section>

        {workspace.isLoading && body("Memuat data...")}

        {workspace.isError && (
          <Section title="Data belum dapat dimuat" palette={palette}>
            {body(getRequestError(workspace.error))}
            <Button
              label="Coba lagi"
              onPress={() => void workspace.refetch()}
            />
          </Section>
        )}

        {data && (
          <>
            <Section title="Folder dan materi" palette={palette}>
              <MobileForm
                palette={palette}
                label="Buat folder"
                fields={[
                  {
                    name: "name",
                    label: "Nama folder",
                    required: true,
                  },
                ]}
                submit={(values) =>
                  action({
                    action: "folder.create",
                    title: values.name,
                  })
                }
              />

              <View style={styles.buttons}>
                <Button
                  label="Semua folder"
                  active={folderId === ""}
                  onPress={() => setFolderId("")}
                />
                {data.folders.map((folder) => (
                  <Button
                    key={folder.id}
                    label={folder.name}
                    active={folderId === folder.id}
                    onPress={() => setFolderId(folder.id)}
                  />
                ))}
              </View>

              {folderId !== "" && (
                <Button
                  label="Hapus folder terpilih"
                  danger
                  onPress={() =>
                    remove({ action: "folder.delete", id: folderId })
                  }
                />
              )}

              <MobileForm
                palette={palette}
                label="Pilih dan unggah materi"
                fields={[
                  {
                    name: "courseId",
                    label: "Mata kuliah",
                    options: data.courses,
                    required: true,
                  },
                  {
                    name: "folderId",
                    label: "Folder",
                    options: data.folders,
                  },
                  {
                    name: "title",
                    label: "Judul materi",
                    required: true,
                  },
                ]}
                submit={(values) => upload(values, "material")}
              />

              {files(
                data.materials.filter(
                  (item) => !folderId || item.folderId === folderId,
                ),
              )}
            </Section>

            <Section title="Lampiran tugas" palette={palette}>
              <MobileForm
                palette={palette}
                label="Pilih dan unggah lampiran"
                fields={[
                  {
                    name: "assignmentId",
                    label: "Tugas",
                    required: true,
                    options: data.assignments.map((item) => ({
                      id: item.id,
                      name: item.title,
                    })),
                  },
                ]}
                submit={(values) => upload(values, "assignment")}
              />
              {files(data.attachments)}
            </Section>

            <Section title="Catatan pribadi" palette={palette}>
              <MobileForm
                palette={palette}
                label="Tambah catatan"
                fields={[
                  {
                    name: "courseId",
                    label: "Mata kuliah",
                    options: data.courses,
                    required: true,
                  },
                  {
                    name: "title",
                    label: "Judul",
                    required: true,
                  },
                  {
                    name: "body",
                    label: "Isi catatan",
                    multiline: true,
                    required: true,
                  },
                ]}
                submit={(values) =>
                  action({
                    action: "note.create",
                    courseId: values.courseId,
                    title: values.title,
                    body: values.body,
                  })
                }
              />

              {data.notes.map((note) => (
                <View key={note.id} style={styles.form}>
                  {editingNote === note.id ? (
                    <MobileForm
                      palette={palette}
                      label="Simpan catatan"
                      fields={[
                        {
                          name: "title",
                          label: "Judul",
                          initial: note.title,
                          required: true,
                        },
                        {
                          name: "body",
                          label: "Isi catatan",
                          initial: note.body,
                          multiline: true,
                          required: true,
                        },
                      ]}
                      submit={async (values) => {
                        await action({
                          action: "note.update",
                          id: note.id,
                          title: values.title,
                          body: values.body,
                        });

                        setEditingNote("");
                      }}
                    />
                  ) : (
                    <>
                      {body(note.title)}
                      {body(note.body)}

                      <View style={styles.buttons}>
                        <Button
                          label="Edit"
                          onPress={() => setEditingNote(note.id)}
                        />
                        <Button
                          label="Hapus"
                          danger
                          onPress={() =>
                            remove({
                              action: "note.delete",
                              id: note.id,
                            })
                          }
                        />
                      </View>
                    </>
                  )}
                </View>
              ))}
            </Section>

            <Section title="Kelompok belajar" palette={palette}>
              <MobileForm
                palette={palette}
                label="Buat kelompok"
                fields={[
                  {
                    name: "title",
                    label: "Nama kelompok",
                    required: true,
                  },
                ]}
                submit={(values) =>
                  action({
                    action: "group.create",
                    title: values.title,
                  })
                }
              />

              <MobileForm
                palette={palette}
                label="Gabung kelompok"
                fields={[
                  {
                    name: "inviteCode",
                    label: "Kode undangan",
                    required: true,
                  },
                ]}
                submit={(values) =>
                  action({
                    action: "group.join",
                    inviteCode: values.inviteCode,
                  })
                }
              />

              <View style={styles.buttons}>
                {data.groups.map((group) => (
                  <Button
                    key={group.id}
                    label={group.name}
                    active={groupId === group.id}
                    onPress={() => setGroupId(group.id)}
                  />
                ))}
              </View>

              {selectedGroup && (
                <View style={styles.form}>
                  {body(selectedGroup.name)}

                  {selectedGroup.role === "OWNER" ? (
                    <>
                      <Text
                        selectable
                        style={[styles.body, { color: palette.text }]}
                      >
                        Kode undangan: {selectedGroup.inviteCode}
                      </Text>

                      <Button
                        label="Perbarui kode undangan"
                        onPress={() =>
                          void run(() =>
                            action({
                              action: "group.rotate",
                              groupId,
                            }),
                          )
                        }
                      />

                      <Button
                        label="Hapus kelompok"
                        danger
                        onPress={() =>
                          remove({ action: "group.delete", groupId })
                        }
                      />
                    </>
                  ) : (
                    <Button
                      label="Keluar kelompok"
                      danger
                      onPress={() => remove({ action: "group.leave", groupId })}
                    />
                  )}

                  {body("Anggota kelompok")}

                  {data.members?.map((member) => (
                    <View key={member.userId} style={styles.form}>
                      {body(`${member.name} — ${member.role}`)}

                      {selectedGroup.role === "OWNER" &&
                        member.role !== "OWNER" && (
                          <Button
                            label="Keluarkan anggota"
                            danger
                            onPress={() =>
                              remove({
                                action: "group.remove",
                                groupId,
                                assigneeId: member.userId,
                              })
                            }
                          />
                        )}
                    </View>
                  ))}

                  {body("Tugas kelompok")}

                  {selectedGroup.role === "OWNER" && (
                    <MobileForm
                      palette={palette}
                      label="Berikan tugas"
                      fields={[
                        {
                          name: "title",
                          label: "Judul tugas",
                          required: true,
                        },
                        {
                          name: "assigneeId",
                          label: "Penanggung jawab",
                          options: (data.members ?? []).map((member) => ({
                            id: member.userId,
                            name: member.name,
                          })),
                          required: true,
                        },
                        {
                          name: "deadline",
                          label: "Deadline (YYYY-MM-DD)",
                        },
                      ]}
                      submit={(values) =>
                        action({
                          action: "task.create",
                          groupId,
                          title: values.title,
                          assigneeId: values.assigneeId,
                          deadline: values.deadline,
                        })
                      }
                    />
                  )}

                  {data.tasks?.map((task) => (
                    <View
                      key={task.id}
                      style={[styles.row, { borderColor: palette.border }]}
                    >
                      {body(task.title)}
                      {body(workspaceStatusLabels[task.status])}

                      {(selectedGroup.role === "OWNER" ||
                        task.assigneeId === initialUser.id) && (
                        <View style={styles.buttons}>
                          {groupStatuses.map((status) => (
                            <Button
                              key={status}
                              label={workspaceStatusLabels[status]}
                              active={status === task.status}
                              onPress={() =>
                                void run(() =>
                                  action({
                                    action: "task.status",
                                    groupId,
                                    id: task.id,
                                    status,
                                  }),
                                )
                              }
                            />
                          ))}
                        </View>
                      )}

                      {selectedGroup.role === "OWNER" && (
                        <>
                          <MobileForm
                            palette={palette}
                            label="Ubah penanggung jawab"
                            fields={[
                              {
                                name: "assigneeId",
                                label: "Anggota",
                                initial: task.assigneeId ?? "",
                                required: true,
                                options: (data.members ?? []).map((member) => ({
                                  id: member.userId,
                                  name: member.name,
                                })),
                              },
                            ]}
                            submit={(values) =>
                              action({
                                action: "task.assign",
                                groupId,
                                id: task.id,
                                assigneeId: values.assigneeId,
                              })
                            }
                          />
                          <Button
                            label="Hapus tugas"
                            danger
                            onPress={() =>
                              remove({
                                action: "task.delete",
                                groupId,
                                id: task.id,
                              })
                            }
                          />
                        </>
                      )}
                    </View>
                  ))}

                  {body("Catatan bersama")}

                  <MobileForm
                    palette={palette}
                    label="Tambah catatan bersama"
                    fields={[
                      {
                        name: "title",
                        label: "Judul",
                        required: true,
                      },
                      {
                        name: "body",
                        label: "Isi catatan",
                        multiline: true,
                        required: true,
                      },
                    ]}
                    submit={(values) =>
                      action({
                        action: "note.create",
                        groupId,
                        title: values.title,
                        body: values.body,
                      })
                    }
                  />

                  {data.sharedNotes?.map((note) => (
                    <View key={note.id} style={styles.form}>
                      {body(note.title)}
                      {body(note.body)}

                      {(note.userId === initialUser.id ||
                        selectedGroup.role === "OWNER") && (
                        <>
                          {editingNote === note.id ? (
                            <MobileForm
                              palette={palette}
                              label="Simpan perubahan"
                              fields={[
                                {
                                  name: "title",
                                  label: "Judul",
                                  initial: note.title,
                                  required: true,
                                },
                                {
                                  name: "body",
                                  label: "Isi",
                                  initial: note.body,
                                  multiline: true,
                                  required: true,
                                },
                              ]}
                              submit={async (values) => {
                                await action({
                                  action: "note.update",
                                  id: note.id,
                                  groupId,
                                  title: values.title,
                                  body: values.body,
                                });

                                setEditingNote("");
                              }}
                            />
                          ) : (
                            <Button
                              label="Edit catatan"
                              onPress={() => setEditingNote(note.id)}
                            />
                          )}

                          <Button
                            label="Hapus catatan"
                            danger
                            onPress={() =>
                              remove({
                                action: "note.delete",
                                id: note.id,
                                groupId,
                              })
                            }
                          />
                        </>
                      )}
                    </View>
                  ))}

                  {body("File kelompok")}

                  <Button
                    label="Unggah lampiran kelompok"
                    onPress={() => void run(() => upload({}, "group"))}
                  />

                  {files(data.groupFiles ?? [], groupId)}

                  {body("Diskusi kelompok")}

                  <MobileForm
                    palette={palette}
                    label="Kirim komentar"
                    fields={[
                      {
                        name: "body",
                        label: "Tulis komentar",
                        multiline: true,
                        required: true,
                      },
                    ]}
                    submit={(values) =>
                      action({
                        action: "comment.create",
                        groupId,
                        body: values.body,
                      })
                    }
                  />

                  {data.comments?.map((comment) => (
                    <View key={comment.id} style={styles.form}>
                      {body(comment.name)}
                      {body(comment.body)}
                    </View>
                  ))}

                  {body("Aktivitas kelompok")}

                  {data.activity?.map((activity) => (
                    <View key={activity.id}>
                      {body(`${activity.name} — ${activity.action}`)}
                    </View>
                  ))}
                </View>
              )}
            </Section>

            <Section title="Sinkronisasi offline" palette={palette}>
              {body(`${pending.length} perubahan tertunda`)}

              {data.assignments.map((item) => (
                <View key={item.id} style={styles.form}>
                  {body(item.title)}

                  <View style={styles.buttons}>
                    {workspaceStatuses.map((status) => (
                      <Button
                        key={status}
                        label={workspaceStatusLabels[status]}
                        active={
                          (pending.find((entry) => entry.id === item.id)
                            ?.status ?? item.status) === status
                        }
                        onPress={() =>
                          void run(() =>
                            updateAssignment({
                              id: item.id,
                              status,
                              updatedAt: item.updatedAt,
                            }),
                          )
                        }
                      />
                    ))}
                  </View>
                </View>
              ))}

              <Button
                label="Sinkronkan perubahan"
                disabled={pending.length === 0}
                onPress={() => void run(synchronize)}
              />

              <Button
                label="Buang antrean"
                danger
                disabled={pending.length === 0}
                onPress={() =>
                  confirm(
                    "Buang perubahan tertunda?",
                    () => void run(() => saveQueue([])),
                  )
                }
              />
            </Section>
          </>
        )}

        <Section title="Backup dan restore" palette={palette}>
          {body("Maksimal tiga snapshot pribadi.")}

          <Button
            label="Buat backup"
            onPress={() =>
              void run(async () => {
                await api.post("/workspace/backups", {}, { timeout: 60000 });

                await backups.refetch();
                notify("Backup berhasil dibuat");
              })
            }
          />

          {backups.data?.map((backup) => (
            <View key={backup.id} style={styles.form}>
              {body(backup.createdAt)}
              <View style={styles.buttons}>
                <Button
                  label="Restore"
                  onPress={() =>
                    confirm(
                      "Data akademik pribadi saat ini akan diganti. Lanjutkan?",
                      () =>
                        void run(async () => {
                          await api.post(
                            `/workspace/backups/${backup.id}/restore`,
                            { confirm: true },
                            { timeout: 60000 },
                          );

                          await saveQueue([]);
                          await client.invalidateQueries();

                          notify("Backup dipulihkan");
                        }),
                    )
                  }
                />

                <Button
                  label="Hapus"
                  danger
                  onPress={() =>
                    confirm(
                      "Hapus backup ini?",
                      () =>
                        void run(async () => {
                          await api.delete(`/workspace/backups/${backup.id}`);

                          await backups.refetch();
                        }),
                    )
                  }
                />
              </View>
            </View>
          ))}
        </Section>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    gap: 16,
  },
  heading: {
    fontSize: 28,
    fontWeight: "800",
    color: "#173c34",
  },
  section: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "800",
  },
  form: {
    gap: 12,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    fontSize: 14,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  button: {
    minHeight: 42,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonLabel: {
    fontSize: 13,
    fontWeight: "700",
  },
  row: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 10,
  },
});
