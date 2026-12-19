import type { Notification } from "@kampushub/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Screen } from "@/components/screen";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/app-button";
import { colors } from "@/constants/app-theme";
import { api, getRequestError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

export default function NotificationsScreen() {
  const client = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);

  const query = useQuery({
    queryKey: ["mobile-notifications", userId],
    queryFn: async () =>
      (
        await api.get<Notification[]>("/notifications", {
          params: {
            limit: 100,
          },
        })
      ).data ?? [],
    refetchInterval: 30_000,
  });

  const mutation = useMutation({
    mutationFn: async ({
      id,
      action,
    }: {
      id?: string;
      action: "read" | "read-all" | "delete";
    }) => {
      if (action === "read-all") {
        return api.patch("/notifications/read-all");
      }

      if (action === "delete") {
        return api.delete(`/notifications/${id}`);
      }

      return api.patch(`/notifications/${id}/read`);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: ["mobile-notifications"],
        }),
        client.invalidateQueries({
          queryKey: ["mobile-dashboard"],
        }),
      ]);
    },
    onError: (error) => Alert.alert("Gagal", getRequestError(error)),
  });

  return (
    <Screen
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      maxWidth={760}
    >
      <Text style={styles.title}>Notifikasi</Text>

      <Text style={styles.description}>
        Pengingat akademik dan informasi akun Anda.
      </Text>

      <View style={styles.section}>
        <AppButton
          title="Tandai semua dibaca"
          variant="outline"
          disabled={
            mutation.isPending ||
            !(query.data ?? []).some((item) => !item.readAt)
          }
          onPress={() =>
            mutation.mutate({
              action: "read-all",
            })
          }
        />

        {query.isPending ? (
          <Text style={styles.description}>Memuat notifikasi...</Text>
        ) : null}

        {query.isError ? (
          <Card>
            <Text style={styles.error}>{getRequestError(query.error)}</Text>

            <AppButton title="Coba lagi" onPress={() => void query.refetch()} />
          </Card>
        ) : null}

        {query.isSuccess && query.data.length === 0 ? (
          <Card>
            <Text style={styles.description}>Belum ada notifikasi.</Text>
          </Card>
        ) : null}

        {query.data?.map((item) => (
          <Card key={item.id} style={styles.item}>
            {!item.readAt ? <Badge label="Baru" tone="success" /> : null}

            <Text style={styles.itemTitle}>{item.title}</Text>

            <Text style={styles.description}>{item.message}</Text>

            <Text style={styles.date}>{formatDateTime(item.createdAt)}</Text>

            <View style={styles.actions}>
              {!item.readAt ? (
                <AppButton
                  title="Tandai dibaca"
                  size="small"
                  variant="outline"
                  disabled={mutation.isPending}
                  onPress={() =>
                    mutation.mutate({
                      action: "read",
                      id: item.id,
                    })
                  }
                />
              ) : null}

              <AppButton
                title="Hapus"
                size="small"
                variant="ghost"
                disabled={mutation.isPending}
                onPress={() =>
                  Alert.alert("Hapus notifikasi?", item.title, [
                    {
                      text: "Batal",
                      style: "cancel",
                    },
                    {
                      text: "Hapus",
                      style: "destructive",
                      onPress: () =>
                        mutation.mutate({
                          action: "delete",
                          id: item.id,
                        }),
                    },
                  ])
                }
              />
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontSize: 29,
    fontWeight: "900",
  },
  description: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 5,
  },
  section: {
    marginTop: 20,
    gap: 12,
  },
  item: {
    gap: 7,
  },
  itemTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: colors.text,
  },
  date: {
    fontSize: 12,
    color: colors.textMuted,
  },
  error: {
    color: colors.danger,
    marginBottom: 12,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
});
