import Constants from "expo-constants";
import { Platform } from "react-native";
import {
  currentCalendarDate,
  shiftCalendarMonth,
  type CalendarResponse,
} from "@kampushub/contracts/calendar";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import {
  getStoredValue,
  setStoredValue,
  removeStoredValue,
} from "@/lib/storage";

const pushTokenKey = "kampushub-expo-push-token";

async function notificationModule() {
  if (Platform.OS === "web") {
    throw new Error("Gunakan browser push melalui website KampusHub");
  }

  return import("expo-notifications");
}

async function prepareNotifications() {
  const Notifications = await notificationModule();

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("academic", {
      name: "Pengingat akademik",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
    });
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  let permission = await Notifications.getPermissionsAsync();

  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync();
  }

  if (!permission.granted) {
    throw new Error("Izin notifikasi tidak diberikan");
  }

  return Notifications;
}

export async function enableRemotePush() {
  const Notifications = await prepareNotifications();

  const projectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    Constants.easConfig?.projectId ||
    Constants.expoConfig?.extra?.eas?.projectId;

  if (!projectId) {
    throw new Error("EAS project ID belum dikonfigurasi");
  }

  const token = (
    await Notifications.getExpoPushTokenAsync({
      projectId,
    })
  ).data;

  await api.post("/push/devices", {
    kind: "EXPO",
    endpoint: token,
  });

  await setStoredValue(pushTokenKey, token);
}

export async function disableRemotePush() {
  const token = await getStoredValue(pushTokenKey);

  if (token) {
    await api.post("/push/unregister", {
      endpoint: token,
    });

    await removeStoredValue(pushTokenKey);
  }
}

export async function clearWorkspaceLocalReminders() {
  if (Platform.OS === "web") {
    return;
  }

  const Notifications = await notificationModule();

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  await Promise.all(
    scheduled
      .filter((item) => item.content.data?.workspaceLocal === true)
      .map((item) =>
        Notifications.cancelScheduledNotificationAsync(item.identifier),
      ),
  );
}

export async function syncWorkspaceLocalReminders() {
  const Notifications = await prepareNotifications();

  const user = useAuthStore.getState().user;

  if (!user) {
    throw new Error("Sesi pengguna tidak tersedia");
  }

  const timezone = user.profile?.timezone ?? "Asia/Jakarta";
  const month = currentCalendarDate(timezone).slice(0, 7);

  const responses = await Promise.all(
    [month, shiftCalendarMonth(month, 1)].map((value) =>
      api.get<CalendarResponse>("/calendar", {
        params: {
          month: value,
        },
      }),
    ),
  );

  if (useAuthStore.getState().user?.id !== user.id) {
    throw new Error("Sesi pengguna telah berubah");
  }

  const events = responses
    .flatMap((response) => response.data.events)
    .filter(
      (event) =>
        event.reminderAt &&
        new Date(event.reminderAt).getTime() > Date.now() &&
        event.status !== "COMPLETED" &&
        event.status !== "SUBMITTED",
    )
    .sort(
      (a, b) =>
        new Date(a.reminderAt!).getTime() - new Date(b.reminderAt!).getTime(),
    )
    .slice(0, 60);

  await clearWorkspaceLocalReminders();

  for (const event of events) {
    if (useAuthStore.getState().user?.id !== user.id) {
      await clearWorkspaceLocalReminders();
      throw new Error("Sesi pengguna telah berubah");
    }

    const date = new Date(event.reminderAt!);

    if (date.getTime() <= Date.now()) {
      continue;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: event.title,
        body: `${event.courseName} · Pengingat akademik`,
        sound: "default",
        data: {
          workspaceLocal: true,
          userId: user.id,
          eventId: event.id,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: "academic",
      },
    });
  }

  return events.length;
}
