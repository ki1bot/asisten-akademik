"use client";

import { createApiClient, getApiErrorMessage } from "@kampushub/api-client";
import axios from "axios";
import { useAuthStore } from "@/stores/auth-store";

const baseURL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ??
  "http://localhost:3001/api";

export const api = createApiClient({
  baseURL,

  getAccessToken: () => useAuthStore.getState().accessToken,

  refreshAccessToken: async () => {
    const refreshToken = useAuthStore.getState().refreshToken;

    if (!refreshToken) {
      return null;
    }

    try {
      const response = await axios.post<{
        accessToken: string;
        refreshToken: string;
      }>(`${baseURL}/auth/refresh`, {
        refreshToken,
      });

      if (useAuthStore.getState().refreshToken !== refreshToken) {
        return null;
      }

      useAuthStore
        .getState()
        .setTokens(response.data.accessToken, response.data.refreshToken);

      return response.data.accessToken;
    } catch (error) {
      if (
        axios.isAxiosError(error) &&
        [400, 401].includes(error.response?.status ?? 0)
      ) {
        return null;
      }

      throw error;
    }
  },

  onUnauthorized: () => {
    useAuthStore.getState().clearSession();

    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  },
});

export function getRequestError(error: unknown): string {
  return getApiErrorMessage(error);
}
