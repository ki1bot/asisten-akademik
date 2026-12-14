import type { ReactNode } from "react";
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { colors } from "@/constants/app-theme";

export function getTabBarLayout(
  width: number,
  bottomInset: number,
  sideInset = 0,
) {
  const margin = width < 380 ? 10 : width < 768 ? 14 : 24;

  return {
    side: Math.max(margin + sideInset, (width - 720) / 2),
    height: 72,
    bottom: bottomInset + 8,
  };
}

interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
  maxWidth?: number;
  includeTabBarSpacing?: boolean;
}

export function Screen({
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  contentContainerStyle,
  maxWidth = 1120,
  includeTabBarSpacing = true,
}: ScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const tabBar = getTabBarLayout(
    width,
    insets.bottom,
    Math.max(insets.left, insets.right),
  );

  const horizontalPadding =
    width < 360 ? 16 : width < 768 ? 20 : width < 1200 ? 28 : 36;

  const topPadding = width >= 768 ? 24 : 14;

  const bottomPadding = includeTabBarSpacing
    ? tabBar.height + tabBar.bottom + 20
    : 48;

  const contentStyle: StyleProp<ViewStyle> = [
    styles.content,
    {
      maxWidth,
      paddingHorizontal: horizontalPadding,
      paddingTop: topPadding,
      paddingBottom: bottomPadding,
    },
    contentContainerStyle,
  ];

  return (
    <SafeAreaView
      edges={
        includeTabBarSpacing
          ? ["top", "left", "right"]
          : ["top", "left", "right", "bottom"]
      }
      style={styles.safeArea}
    >
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          contentContainerStyle={styles.scrollContainer}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
                progressBackgroundColor={colors.surface}
              />
            ) : undefined
          }
        >
          <View style={contentStyle}>{children}</View>
        </ScrollView>
      ) : (
        <View style={styles.staticContainer}>
          <View style={[contentStyle, styles.flex]}>{children}</View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContainer: {
    flexGrow: 1,
  },
  staticContainer: {
    flex: 1,
    alignItems: "center",
  },
  flex: {
    flex: 1,
  },
  content: {
    width: "100%",
    minWidth: 0,
    alignSelf: "center",
    ...Platform.select({
      web: {
        minHeight: "100%",
      },
    }),
  },
});
