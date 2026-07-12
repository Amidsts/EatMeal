import {
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";
import { BASE_URL, useMockData } from "@/lib/config";
import { setAccessToken, clearAuth } from "../authSlice";

export type ExtraOptions = {
  skipAuth?: boolean;
  /** Dev-only: when set and ENV === "development", short-circuits the network call and resolves with this instead. */
  mock?: (args: FetchArgs) => unknown;
};

const rawBaseQuery = fetchBaseQuery({
  baseUrl: BASE_URL,
  credentials: "include",
});

const baseQueryWithAuth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  ExtraOptions
> = (args, api, extraOptions) => {
  const state = api.getState() as { auth: { accessToken: string | null } };
  const token = state.auth.accessToken;
  const request = typeof args === "string" ? { url: args } : args;

  if (!extraOptions?.skipAuth && token) {
    request.headers = { ...request.headers, Authorization: `Bearer ${token}` };
  }

  return rawBaseQuery(request, api, extraOptions);
};

let isRefreshing = false;
let refreshQueue: (() => void)[] = [];

function flushQueue() {
  refreshQueue.forEach((cb) => cb());
  refreshQueue = [];
}

export const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  ExtraOptions
> = async (args, api, extraOptions) => {
  if (useMockData && extraOptions?.mock) {
    const request = typeof args === "string" ? { url: args } : args;
    return { data: extraOptions.mock(request) };
  }

  let result = await baseQueryWithAuth(args, api, extraOptions);

  if (result.error?.status === 401 && !extraOptions?.skipAuth) {
    if (isRefreshing) {
      await new Promise<void>((resolve) => refreshQueue.push(resolve));
      return await baseQueryWithAuth(args, api, extraOptions);
    }

    isRefreshing = true;
    try {
      const refreshResult = await rawBaseQuery(
        { url: "/auth/refresh-token", method: "GET" },
        api,
        extraOptions,
      );

      if (refreshResult.data) {
        const { accessToken } = refreshResult.data as { accessToken: string };
        api.dispatch(setAccessToken(accessToken));
        result = await baseQueryWithAuth(args, api, extraOptions);
      } else {
        refreshQueue = [];
        api.dispatch(clearAuth());
        sessionStorage.removeItem("pendingEmail");
        window.location.href = "/signin";
        return result;
      }
    } finally {
      isRefreshing = false;
      flushQueue();
    }
  }

  return result;
};
