import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from "axios";

export interface ApiClientOptions {
  baseURL: string;
  getAccessToken: () => string | null | Promise<string | null>;
  refreshAccessToken?: () => Promise<string | null>;
  onUnauthorized?: () => void | Promise<void>;
}

interface RetryableRequest extends InternalAxiosRequestConfig {
  _retry?: boolean;
  _sentToken?: string | null;
}

const publicAuthPaths = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/verify-email",
]);

function isPublicAuthRequest(url?: string): boolean {
  const path = (url ?? "").split("?")[0].replace(/\/$/, "");

  return publicAuthPaths.has(path.startsWith("/") ? path : `/${path}`);
}

export function createApiClient(options: ApiClientOptions): AxiosInstance {
  const client = axios.create({
    baseURL: options.baseURL.replace(/\/$/, ""),
    timeout: 15000,
    headers: {
      "Content-Type": "application/json",
    },
  });

  let pending: {
    from: string;
    promise: Promise<string | null>;
  } | null = null;

  let lastRefresh: {
    from: string;
    to: string;
  } | null = null;

  function refreshOnce(from: string): Promise<string | null> {
    if (pending?.from === from) {
      return pending.promise;
    }

    const promise = Promise.resolve()
      .then(async () => {
        if ((await options.getAccessToken()) !== from) {
          return null;
        }

        const token = (await options.refreshAccessToken?.()) ?? null;

        if (token && (await options.getAccessToken()) === token) {
          lastRefresh = {
            from,
            to: token,
          };

          return token;
        }

        if ((await options.getAccessToken()) === from) {
          await options.onUnauthorized?.();
        }

        return null;
      })
      .finally(() => {
        if (pending?.promise === promise) {
          pending = null;
        }
      });

    pending = {
      from,
      promise,
    };

    return promise;
  }

  client.interceptors.request.use(async (config) => {
    const request = config as RetryableRequest;

    if (isPublicAuthRequest(request.url)) {
      request.headers.delete("Authorization");
      request._sentToken = null;

      return request;
    }

    const token = await options.getAccessToken();

    if (request._retry && request._sentToken !== token) {
      throw new Error("Sesi pengguna telah berubah");
    }

    request._sentToken = token;

    if (token) {
      request.headers.set("Authorization", `Bearer ${token}`);
    } else {
      request.headers.delete("Authorization");
    }

    return request;
  });

  client.interceptors.response.use(
    (response) => response,

    async (error: AxiosError) => {
      const request = error.config as RetryableRequest | undefined;

      if (
        error.response?.status !== 401 ||
        !request ||
        request._retry ||
        isPublicAuthRequest(request.url) ||
        !request._sentToken
      ) {
        return Promise.reject(error);
      }

      const from = request._sentToken;

      request._retry = true;

      const current = await options.getAccessToken();

      let token: string | null = null;

      if (pending?.from === from) {
        token = await pending.promise;
      } else if (current === from) {
        token = await refreshOnce(from);
      } else if (lastRefresh?.from === from && lastRefresh.to === current) {
        token = current;
      }

      if (!token || (await options.getAccessToken()) !== token) {
        return Promise.reject(error);
      }

      request._sentToken = token;

      request.headers.set("Authorization", `Bearer ${token}`);

      return client(request);
    },
  );

  return client;
}

export function getApiErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error
      ? error.message
      : "Terjadi kesalahan yang tidak diketahui";
  }

  const data = error.response?.data as
    | {
        message?: string | string[];
      }
    | undefined;

  if (Array.isArray(data?.message)) {
    return data.message.join(", ");
  }

  return data?.message ?? "Gagal terhubung ke server";
}
