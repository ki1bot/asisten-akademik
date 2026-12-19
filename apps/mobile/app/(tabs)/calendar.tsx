import {
  calendarDateLabel,
  calendarDays,
  calendarEventLabels,
  calendarEventTime,
  calendarMonthLabel,
  calendarWeekdays,
  currentCalendarDate,
  shiftCalendarMonth,
  type CalendarEvent,
  type CalendarResponse,
} from "@kampushub/contracts/calendar";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Screen } from "@/components/screen";
import { Card } from "@/components/ui/card";
import { AppButton } from "@/components/ui/app-button";
import { Badge } from "@/components/ui/badge";
import { colors } from "@/constants/app-theme";
import { api, getRequestError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

export default function CalendarScreen() {
  const user = useAuthStore((state) => state.user);
  const timezone = user?.profile?.timezone ?? "Asia/Jakarta";

  const [month, setMonth] = useState(() =>
    currentCalendarDate(timezone).slice(0, 7),
  );

  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["mobile-calendar", user?.id, month],
    queryFn: async () =>
      (
        await api.get<CalendarResponse>("/calendar", {
          params: { month },
        })
      ).data,
    staleTime: 0,
    refetchInterval: 30_000,
  });

  const zone = query.data?.timezone ?? timezone;
  const today = currentCalendarDate(zone);
  const events = query.data?.events ?? [];

  const visible = selected
    ? events.filter((event) => event.date === selected)
    : events;

  function changeMonth(offset: number) {
    setMonth((value) => shiftCalendarMonth(value, offset));
    setSelected(null);
  }

  async function addToDevice(event: CalendarEvent) {
    if (Platform.OS === "web") {
      return;
    }

    setAdding(event.id);

    try {
      const calendar = await import("expo-calendar/legacy");

      const start = event.allDay
        ? new Date(`${event.date}T00:00:00`)
        : new Date(event.startAt);

      const end = event.allDay
        ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
        : event.endAt
          ? new Date(event.endAt)
          : new Date(start.getTime() + 30 * 60_000);

      await calendar.createEventInCalendarAsync({
        title: event.title,
        startDate: start,
        endDate: end,
        allDay: event.allDay,
        location: event.room,
        notes: event.courseName,
      });
    } catch (error) {
      Alert.alert("Kalender tidak dapat dibuka", getRequestError(error));
    } finally {
      setAdding(null);
    }
  }

  return (
    <Screen
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      maxWidth={760}
    >
      <Text style={styles.title}>Kalender akademik</Text>

      <Text style={styles.subtitle}>
        Jadwal, tugas, dan ujian dalam satu agenda.
      </Text>

      <Card style={styles.section}>
        <Text style={styles.month}>{calendarMonthLabel(month)}</Text>

        <View style={styles.buttons}>
          <AppButton
            title="‹"
            variant="outline"
            size="small"
            onPress={() => changeMonth(-1)}
            accessibilityLabel="Bulan sebelumnya"
          />

          <AppButton
            title="Hari ini"
            variant="outline"
            size="small"
            onPress={() => {
              setMonth(today.slice(0, 7));
              setSelected(today);
            }}
          />

          <AppButton
            title="›"
            variant="outline"
            size="small"
            onPress={() => changeMonth(1)}
            accessibilityLabel="Bulan berikutnya"
          />
        </View>

        <View style={styles.grid}>
          {calendarWeekdays.map((day) => (
            <View key={day} style={styles.weekday}>
              <Text style={styles.weekdayText}>{day}</Text>
            </View>
          ))}

          {calendarDays(month).map((date, index) => {
            if (!date) {
              return <View key={`empty-${index}`} style={styles.cell} />;
            }

            const count = events.filter((event) => event.date === date).length;

            const active = selected === date;

            return (
              <View key={date} style={styles.cell}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: active,
                  }}
                  accessibilityLabel={`${calendarDateLabel(date)}, ${count} agenda`}
                  onPress={() =>
                    setSelected((value) => (value === date ? null : date))
                  }
                  style={[
                    styles.day,
                    date === today && styles.today,
                    active && styles.active,
                  ]}
                >
                  <Text style={[styles.dayText, active && styles.activeText]}>
                    {Number(date.slice(-2))}
                  </Text>

                  {count > 0 ? (
                    <Text style={[styles.count, active && styles.activeText]}>
                      {count}
                    </Text>
                  ) : null}
                </Pressable>
              </View>
            );
          })}
        </View>
      </Card>

      <View style={styles.section}>
        <Text style={styles.heading}>
          {selected ? calendarDateLabel(selected) : "Agenda bulan ini"}
        </Text>

        {selected ? (
          <AppButton
            title="Semua tanggal"
            variant="ghost"
            onPress={() => setSelected(null)}
          />
        ) : null}

        {query.isPending ? (
          <Text style={styles.subtitle}>Memuat kalender...</Text>
        ) : null}

        {query.isError ? (
          <Card>
            <Text style={styles.error}>{getRequestError(query.error)}</Text>

            <AppButton title="Coba lagi" onPress={() => void query.refetch()} />
          </Card>
        ) : null}

        {query.isSuccess && visible.length === 0 ? (
          <Card>
            <Text style={styles.subtitle}>
              Tidak ada agenda pada periode ini.
            </Text>
          </Card>
        ) : null}

        {visible.map((event) => (
          <Card key={event.id} style={styles.event}>
            <Badge
              label={calendarEventLabels[event.type]}
              tone={
                event.type === "EXAM"
                  ? "danger"
                  : event.type === "ASSIGNMENT"
                    ? "warning"
                    : "success"
              }
            />

            <Text style={styles.eventTitle}>{event.title}</Text>

            <Text style={styles.subtitle}>
              {event.courseName}
              {event.room ? ` · ${event.room}` : ""}
            </Text>

            <Text style={styles.subtitle}>
              {calendarDateLabel(event.date)} · {calendarEventTime(event, zone)}
            </Text>

            {event.status ? (
              <Text style={styles.subtitle}>{event.status}</Text>
            ) : null}

            {Platform.OS !== "web" ? (
              <AppButton
                title="Tambah ke kalender perangkat"
                variant="outline"
                size="small"
                loading={adding === event.id}
                disabled={adding !== null}
                onPress={() => addToDevice(event)}
              />
            ) : null}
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
  subtitle: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },
  section: {
    marginTop: 20,
    gap: 12,
  },
  month: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  heading: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "900",
  },
  buttons: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  weekday: {
    width: "14.2857%",
    alignItems: "center",
    paddingVertical: 7,
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
  },
  cell: {
    width: "14.2857%",
    padding: 2,
    minHeight: 48,
  },
  day: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  today: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  active: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayText: {
    color: colors.text,
    fontWeight: "800",
    fontSize: 13,
  },
  count: {
    color: colors.success,
    fontSize: 10,
    fontWeight: "800",
  },
  activeText: {
    color: colors.white,
  },
  event: {
    gap: 8,
  },
  eventTitle: {
    color: colors.text,
    fontWeight: "900",
    fontSize: 16,
  },
  error: {
    color: colors.danger,
    marginBottom: 12,
  },
});
