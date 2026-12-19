import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useAuthStore } from "@/stores/auth-store";
import { removeStoredValue } from "@/lib/storage";
import { clearWorkspaceLocalReminders } from "@/lib/workspace-notifications";

export function Providers({ children }: { children: ReactNode }) {
  const hydrate = useAuthStore((state) => state.hydrate);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnReconnect: true,
          },
          mutations: {
            retry: 0,
          },
        },
      }),
  );

  useEffect(() => {
    const unsubscribe = useAuthStore.subscribe((state, previous) => {
      if (state.user?.id === previous.user?.id) {
        return;
      }

      queryClient.clear();

      if (previous.user) {
        void removeStoredValue(`kampushub-sync-${previous.user.id}`).catch(
          () => undefined,
        );

        void clearWorkspaceLocalReminders().catch(() => undefined);
      }
    });

    void hydrate();

    return unsubscribe;
  }, [hydrate, queryClient]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
