import { Ionicons } from "@expo/vector-icons";
import { Redirect, Tabs, useRouter } from "expo-router";
import { Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTabBarLayout } from "@/components/screen";
import { LoadingScreen } from "@/components/loading-screen";
import { colors, radii, shadows } from "@/constants/app-theme";
import { useAuthStore } from "@/stores/auth-store";

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({
  focused,
  size,
  active,
  inactive,
}: {
  focused: boolean;
  size: number;
  active: IconName;
  inactive: IconName;
}) {
  return (
    <Ionicons
      name={focused ? active : inactive}
      size={size}
      color={focused ? colors.primary : colors.textSoft}
    />
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();

  const hydrated = useAuthStore((state) => state.hydrated);
  const accessToken = useAuthStore((state) => state.accessToken);

  if (!hydrated) {
    return <LoadingScreen />;
  }

  if (!accessToken) {
    return <Redirect href="/login" />;
  }

  const tabBar = getTabBarLayout(
    width,
    insets.bottom,
    Math.max(insets.left, insets.right),
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: "below-icon",
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSoft,
        sceneStyle: {
          backgroundColor: colors.background,
        },
        tabBarLabelStyle: {
          marginTop: 2,
          fontSize: width < 360 ? 9 : 10,
          lineHeight: 13,
          fontWeight: "800",
        },
        tabBarIconStyle: {
          marginTop: 3,
        },
        tabBarItemStyle: {
          minHeight: 54,
          paddingTop: 4,
          borderRadius: radii.medium,
        },
        tabBarStyle: {
          position: "absolute",
          start: tabBar.side,
          end: tabBar.side,
          bottom: tabBar.bottom,
          height: tabBar.height,
          paddingTop: 5,
          paddingBottom: 5,
          paddingHorizontal: 0,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.extraLarge,
          backgroundColor: colors.surface,
          ...shadows.elevated,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Beranda",
          headerShown: true,
          headerTitle: "KampusHub",
          headerTintColor: colors.primary,
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerShadowVisible: false,
          headerRight: () => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingRight: 12,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Workspace"
                onPress={() => router.push("/workspace")}
                style={{ padding: 8 }}
              >
                <Ionicons
                  name="folder-open-outline"
                  size={23}
                  color={colors.primary}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Akademik"
                onPress={() => router.push("/academics")}
                style={{ padding: 8 }}
              >
                <Ionicons
                  name="school-outline"
                  size={23}
                  color={colors.primary}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Notifikasi"
                onPress={() => router.push("/notifications")}
                style={{ padding: 8 }}
              >
                <Ionicons
                  name="notifications-outline"
                  size={23}
                  color={colors.primary}
                />
              </Pressable>
            </View>
          ),
          tabBarIcon: ({ size, focused }) => (
            <TabIcon
              size={size}
              focused={focused}
              active="grid"
              inactive="grid-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="agenda"
        options={{
          title: "Jadwal",
          tabBarIcon: ({ size, focused }) => (
            <TabIcon
              size={size}
              focused={focused}
              active="time"
              inactive="time-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="assignments"
        options={{
          title: "Tugas",
          tabBarIcon: ({ size, focused }) => (
            <TabIcon
              size={size}
              focused={focused}
              active="checkbox"
              inactive="checkbox-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="calendar"
        options={{
          title: "Kalender",
          tabBarIcon: ({ size, focused }) => (
            <TabIcon
              size={size}
              focused={focused}
              active="calendar"
              inactive="calendar-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: "Akun",
          tabBarIcon: ({ size, focused }) => (
            <TabIcon
              size={size}
              focused={focused}
              active="person"
              inactive="person-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="academics"
        options={{
          href: null,
          title: "Akademik",
        }}
      />

      <Tabs.Screen
        name="notifications"
        options={{
          href: null,
          title: "Notifikasi",
        }}
      />

      <Tabs.Screen
        name="workspace"
        options={{
          href: null,
          title: "Workspace",
        }}
      />
    </Tabs>
  );
}
