const API_BASE = "/api/v1";
const TOKEN_STORAGE_KEY = "money_shift_token";

export interface ApiFieldError {
  field: string;
  reason: string;
}

interface RawBackendErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: ApiFieldError[] | Record<string, unknown>;
  };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiFieldError[];
  readonly isNetworkError: boolean;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: ApiFieldError[];
    isNetworkError?: boolean;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.details = params.details ?? [];
    this.isNetworkError = params.isNetworkError ?? false;
  }
}

type UnauthorizedListener = () => void;
let onUnauthorizedListener: UnauthorizedListener | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedListener | null): void {
  onUnauthorizedListener = handler;
}

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota failures; session remains active in memory for current tab
  }
}

export function clearAuthToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export interface ApiRequestOptions extends RequestInit {
  skipAuth?: boolean;
}

/**
 * Centralized API wrapper for all /api/v1/* requests.
 * - Uses relative paths only (Vite proxy in dev, Nginx in production).
 * - Attaches Bearer JWT when present.
 * - Preserves browser multipart boundaries for FormData uploads.
 * - Normalizes backend and network errors into ApiClientError.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { skipAuth = false, headers: customHeaders, body, ...rest } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = normalizedPath.startsWith(API_BASE)
    ? normalizedPath
    : `${API_BASE}${normalizedPath}`;

  const headers = new Headers(customHeaders);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  if (!isFormData && body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = skipAuth ? null : getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers,
      body,
    });
  } catch {
    throw new ApiClientError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "Unable to connect to Money Shift. Check your internet connection and try again.",
      isNetworkError: true,
    });
  }

  if (!response.ok) {
    let parsed: RawBackendErrorEnvelope | null = null;
    try {
      parsed = (await response.json()) as RawBackendErrorEnvelope;
    } catch {
      parsed = null;
    }

    const code = parsed?.error?.code ?? `HTTP_${response.status}`;
    const message =
      parsed?.error?.message ??
      (response.status >= 500
        ? "A server error occurred. Please try again shortly."
        : "The request could not be completed.");

    const rawDetails = parsed?.error?.details;
    const details = Array.isArray(rawDetails)
      ? rawDetails.filter(
          (item): item is ApiFieldError =>
            typeof item === "object" &&
            item !== null &&
            typeof item.field === "string" &&
            typeof item.reason === "string"
        )
      : [];

    if (response.status === 401 && token && onUnauthorizedListener) {
      onUnauthorizedListener();
    }

    throw new ApiClientError({
      status: response.status,
      code,
      message,
      details,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
