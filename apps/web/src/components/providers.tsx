"use client";

import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import type { AccountPreferences } from "@kampushub/contracts/workspace";
import { useEffect, useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

function AccountTheme() {
  const userId = useAuthStore((state) => state.user?.id);
  const hydrated = useAuthStore((state) => state.hydrated);
  const accessToken = useAuthStore((state) => state.accessToken);

  const preferences = useQuery({
    queryKey: ["workspace-preferences", userId],
    queryFn: async () => {
      const response = await api.get<AccountPreferences>(
        "/account/preferences",
      );

      return response.data;
    },
    enabled: hydrated && Boolean(userId && accessToken),
  });

  useEffect(() => {
    document.documentElement.dataset.accountTheme =
      userId && accessToken ? (preferences.data?.theme ?? "light") : "light";

    return () => {
      delete document.documentElement.dataset.accountTheme;
    };
  }, [userId, accessToken, preferences.data?.theme]);

  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
            retry: 1,
          },
          mutations: {
            retry: 0,
          },
        },
      }),
  );

  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return useAuthStore.subscribe((state, previous) => {
      if (previous.user?.id === state.user?.id) {
        return;
      }

      queryClient.clear();

      if (previous.user) {
        try {
          sessionStorage.removeItem(`kampushub-sync-${previous.user.id}`);
        } catch {
          return;
        }
      }
    });
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AccountTheme />

      {children}

      <Toaster
        position="top-right"
        richColors
        closeButton
        toastOptions={{
          className: "font-sans",
        }}
      />
    </QueryClientProvider>
  );
}
