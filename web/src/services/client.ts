import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from "axios";
import { BASE_URL } from "@/lib/config";
import { store } from "@/store";
import { clearAuth, setAccessToken } from "@/store/authSlice";

// Extend Axios config types to carry the skipAuth flag through the interceptor chain
declare module "axios" {
  interface InternalAxiosRequestConfig {
    skipAuth?: boolean;
  }
  interface AxiosRequestConfig {
    skipAuth?: boolean;
  }
}

const axiosClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

axiosClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (config.skipAuth) return config;
  const token = store.getState().auth.accessToken; // reading state outside react component
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let isRefreshing = false;
let refreshQueue: ((token: string) => void)[] = [];

function flushQueue(token: string) {
  refreshQueue.forEach((cb) => cb(token));
  refreshQueue = [];
}

axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config as AxiosRequestConfig & { _retry?: boolean; skipAuth?: boolean };

    // Skip refresh for unauthenticated endpoints and already-retried requests
    if (error.response?.status !== 401 || original._retry || original.skipAuth) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve) => {
        refreshQueue.push((newToken) => {
          original.headers = { ...original.headers, Authorization: `Bearer ${newToken}` };
          original._retry = true;
          resolve(axiosClient(original));
        });
      });
    }

    original._retry = true;
    isRefreshing = true;

    try {
      const { data } = await axios.get<{ accessToken: string }>(
        `${BASE_URL}/auth/refresh-token`,
        { withCredentials: true },
      );
      store.dispatch(setAccessToken(data.accessToken)); // writing state outside react component
      flushQueue(data.accessToken);
      original.headers = {
        ...original.headers,
        Authorization: `Bearer ${data.accessToken}`,
      };
      return axiosClient(original);
    } catch {
      refreshQueue = [];
      store.dispatch(clearAuth());
      sessionStorage.removeItem("pendingEmail");
      window.location.href = "/signin";
      return Promise.reject(error);
    } finally {
      isRefreshing = false;
    }
  },
);

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  skipAuth?: boolean;
};

export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, headers, skipAuth } = options;
  const response = await axiosClient.request<T>({ url: endpoint, method, data: body, headers, skipAuth });
  return response.data as T;
}
