import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { getTokenReliable } from "../storage/token.storage";
import { shouldAutoClearOn401, invokeAuthSignOut } from "../auth/authSession";
import { stickySignedMediaUrl } from "../utils/stickySignedUrlCache";
import { installAxiosGetDedupe } from "./requestCache";
import { noteOutgoingRequest } from "../utils/duplicateRequestDetect";
import {
  classifyRequestPriority,
  scheduleHttpRequestPromise,
  shouldBypassHttpScheduler
} from "./httpScheduler";

type RetryableConfig = InternalAxiosRequestConfig & {
  __retryCount?: number;
  __authRetry?: boolean;
  __bypassHttpScheduler?: boolean;
  __httpPriority?: "P0" | "P1" | "P2";
};

function isTransientNetworkError(err: AxiosError): boolean {
  if (err.response) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "ERR_NETWORK" ||
    code === "ECONNABORTED" ||
    code === "ETIMEDOUT" ||
    msg.includes("network") ||
    msg.includes("timeout")
  );
}

const PRODUCTION_API = "https://api.konguvettuvagounder.com/api";

/**
 * Production API must use www (Apache 301 on bare domain breaks some clients).
 * Normalize env / extra / fallback to a single canonical URL.
 */
export function normalizeApiBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  if (!trimmed) return PRODUCTION_API;
  try {
    const u = new URL(trimmed);
    if (u.hostname === "infosensetechnologies.com") {
      u.hostname = "www.infosensetechnologies.com";
    }
    let out = u.toString().replace(/\/+$/, "");
    if (!out.endsWith("/api")) out = `${out}/api`;
    return out;
  } catch {
    return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
  }
}

function readEnvApiUrl(): string | undefined {
  try {
    const fromExtra = Constants.expoConfig?.extra?.apiUrl as string | undefined;
    if (fromExtra?.trim()) return fromExtra.trim();
    return process.env.EXPO_PUBLIC_API_URL?.trim();
  } catch {
    return undefined;
  }
}

/**
 * API base URL (must end with /api). Re-read env each call so `expo start` picks up .env changes.
 */
export function getApiBaseUrl(): string {
  const isWeb =
    typeof window !== "undefined" && typeof window.location !== "undefined";
  const raw = readEnvApiUrl();
  const trimmed = String(raw ?? "").trim();
  let base = trimmed ? normalizeApiBaseUrl(trimmed) : PRODUCTION_API;

  if (
    isWeb &&
    (!trimmed || !trimmed.startsWith("http") || trimmed.startsWith(window.location.origin))
  ) {
    base = PRODUCTION_API;
  }

  return normalizeApiBaseUrl(base);
}

/** Server base URL (no /api) – for building absolute image URLs */
export function getServerBaseUrl(): string {
  return getApiBaseUrl().replace(/\/api\/?$/, "");
}

export const api = axios.create({
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json"
  }
});

/**
 * Request pipeline (P4B):
 *   caller → GET dedupe (reuse in-flight) → priority scheduler (new only) → axios
 * Non-GET mutations also go through the scheduler (P0) unless bypassed (auth retry / uploads).
 */
installAxiosGetDedupe(api, {
  wrapNew: (run, config) => {
    if (shouldBypassHttpScheduler(config as RetryableConfig)) {
      return run();
    }
    const priority = classifyRequestPriority(config as RetryableConfig);
    return scheduleHttpRequestPromise(priority, run);
  }
});

const scheduledRequest = api.request.bind(api);
api.request = function scheduledApiRequest(config: RetryableConfig) {
  const method = String(config?.method || "get").toLowerCase();
  // GETs already pass through dedupe → scheduler via installAxiosGetDedupe.
  if (method === "get" || method === "head") {
    return scheduledRequest(config);
  }
  if (shouldBypassHttpScheduler(config)) {
    return scheduledRequest(config);
  }
  const priority = classifyRequestPriority(config);
  return scheduleHttpRequestPromise(priority, () => scheduledRequest(config));
};

api.interceptors.request.use(async (config) => {
  config.baseURL = getApiBaseUrl();
  try {
    const token = await getTokenReliable();
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch {
    /* SecureStore */
  }
  try {
    const method = config.method ?? "get";
    noteOutgoingRequest(method, api.getUri(config));
  } catch {
    /* metrics only */
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const config = err.config as RetryableConfig | undefined;

    if (
      Platform.OS === "android" &&
      config &&
      !config.__retryCount &&
      isTransientNetworkError(err) &&
      (config.method ?? "get").toLowerCase() === "get"
    ) {
      config.__retryCount = 1;
      await new Promise((r) => setTimeout(r, 900));
      config.baseURL = getApiBaseUrl();
      try {
        return await api.request(config);
      } catch (retryErr) {
        err = retryErr as AxiosError;
      }
    }

    const retryStatus = err.response?.status;
    if (retryStatus === 401 && config && !config.__authRetry) {
      config.__authRetry = true;
      try {
        const token = await getTokenReliable();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
          await new Promise((r) => setTimeout(r, 250));
          config.baseURL = getApiBaseUrl();
          return await api.request(config);
        }
      } catch {
        /* fall through */
      }
    }

    if (retryStatus === 401 && shouldAutoClearOn401() && shouldSignOutOn401(err, config)) {
      try {
        await invokeAuthSignOut();
      } catch {
        /* ignore */
      }
    }
    return Promise.reject(err);
  }
);

function get401Message(err: AxiosError): string {
  const msg = (err.response?.data as { message?: string } | undefined)?.message;
  return typeof msg === "string" ? msg : "";
}

/** Only sign out on confirmed session invalidation — not transient missing-token races. */
export function isSessionInvalid401(err: unknown): boolean {
  if (!err || typeof err !== "object" || !("response" in err)) return false;
  const ax = err as AxiosError;
  if (ax.response?.status !== 401) return false;
  const msg = get401Message(ax);
  if (msg === "Unauthorized") return false;
  const url = String((ax.config as RetryableConfig | undefined)?.url ?? "");
  return msg === "Invalid or expired token" || url.includes("/auth/me");
}

function shouldSignOutOn401(err: AxiosError, config?: RetryableConfig): boolean {
  const msg = get401Message(err);
  if (msg === "Unauthorized") return false;
  const url = String(config?.url ?? "");
  return msg === "Invalid or expired token" || url.includes("/auth/me");
}

export function getErrorStatus(err: unknown): number | undefined {
  return err && typeof err === "object" && "response" in err
    ? (err as AxiosError).response?.status
    : undefined;
}

const GENERIC_USER_ERROR = "Something went wrong. Please try again.";
const NETWORK_USER_ERROR =
  "Could not reach the server. Check your internet connection and try again.";

function leaksInfrastructure(text: string): boolean {
  if (/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(text)) return true;
  if (/\[[0-9a-f:]+\]/i.test(text)) return true;
  if (/https?:\/\//i.test(text)) return true;
  if (/\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0)\b/i.test(text)) return true;
  if (/\b(?:api|www)\.[a-z0-9.-]+\.[a-z]{2,}\b/i.test(text)) return true;
  if (/[a-z0-9.-]+\.[a-z]{2,}\/\d/i.test(text)) return true;
  if (/konguvettuvagounder|infosensetechnologies|digitalhouse\/backend|EXPO_PUBLIC_API/i.test(text)) {
    return true;
  }
  if (/\/api\b/i.test(text) && /reach|connect|url|gateway|server/i.test(text)) return true;
  return false;
}

function looksLikeTransportFailure(text: string): boolean {
  return /failed to connect|unable to resolve host|econnrefused|enotfound|etimedout|err_network|econnaborted|ehostunreach|network request failed|socket exception|ssl handshake|cleartext|unknownhost/i.test(
    text
  );
}

/** Strip hosts, IPs, and transport traces before showing an error to a member. */
export function sanitizeUserFacingError(message: string | null | undefined): string {
  const text = (message ?? "").trim();
  if (!text) return GENERIC_USER_ERROR;
  if (leaksInfrastructure(text) || looksLikeTransportFailure(text)) {
    return NETWORK_USER_ERROR;
  }
  return text;
}

export function getAuthErrorMessage(err: unknown): string {
  if (!err || typeof err !== "object") return GENERIC_USER_ERROR;
  const ax = err as AxiosError;
  const transportText = `${ax.code ?? ""} ${ax.message ?? ""}`.trim();

  if (__DEV__) {
    const requestPath = ax.config?.url?.split(/[?#]/, 1)[0];
    const route = requestPath?.startsWith("/") && !requestPath.startsWith("//")
      ? requestPath.replace(/(\/post-links\/)[A-Za-z0-9_-]+$/, "$1:code")
      : undefined;
    console.warn("[DigitalHouse] API error", {
      method: ax.config?.method?.toUpperCase(),
      route,
      code: ax.code,
      message: ax.message,
      status: ax.response?.status
    });
  }

  if (looksLikeTransportFailure(transportText) || leaksInfrastructure(ax.message ?? "")) {
    return NETWORK_USER_ERROR;
  }

  const msg = (ax.response?.data as { message?: string })?.message;
  if (typeof msg === "string" && msg.trim()) {
    return sanitizeUserFacingError(msg);
  }
  const status = ax.response?.status;
  if (status === 401) {
    return "Session expired or not signed in. Please log in again and retry.";
  }
  if (status === 403) {
    return "Your account cannot access this feature yet.";
  }
  if (status === 400) return "Invalid request. Please check your details.";
  if (status === 409) {
    return "This mobile number/email is already registered.";
  }
  if (status === 500) return "Server error. Please try again in a moment.";
  if (status === 502 || status === 504) {
    return "The server is temporarily unavailable. Please try again in a moment.";
  }
  if (status === 503) return "Server is starting up. Please try again in a few seconds.";
  if (status === 404) {
    return "This item could not be found.";
  }
  if (ax.code === "ECONNABORTED" || ax.message?.toLowerCase().includes("timeout")) {
    return "Request timed out. Please check your connection and try again.";
  }
  if (
    !ax.response &&
    (ax.code === "ECONNREFUSED" ||
      ax.code === "ERR_NETWORK" ||
      ax.code === "ENOTFOUND" ||
      ax.code === "ETIMEDOUT" ||
      ax.message?.toLowerCase().includes("network") ||
      ax.message?.toLowerCase().includes("connect"))
  ) {
    return NETWORK_USER_ERROR;
  }
  if (err instanceof Error && err.message.trim()) {
    return sanitizeUserFacingError(err.message);
  }
  return "Request failed. Please try again.";
}

function toGoogleDriveDirectUrl(url: string): string | null {
  const match = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (!match) return null;
  return `https://drive.google.com/uc?export=view&id=${match[1]}`;
}

export function getImageUrl(uri: string | null | undefined): string | null {
  if (!uri || typeof uri !== "string" || !uri.trim()) return null;
  const trimmed = uri.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const driveDirect = toGoogleDriveDirectUrl(trimmed);
    if (driveDirect) return driveDirect;
    // Reuse the same signature for a given object path until near expiry.
    return stickySignedMediaUrl(trimmed) ?? trimmed;
  }
  const base = getServerBaseUrl().replace(/\/$/, "");
  return trimmed.startsWith("/") ? `${base}${trimmed}` : `${base}/${trimmed}`;
}
