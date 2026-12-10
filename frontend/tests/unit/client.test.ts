import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  setAuthToken,
  setUnauthorizedHandler,
} from "../../src/api/client";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("frontend typed API client (src/api/client.ts)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: createMemoryStorage() });
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setUnauthorizedHandler(null);
  });

  it("attaches Bearer token and JSON Content-Type for authenticated JSON requests", async () => {
    setAuthToken("jwt-test-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiRequest<{ ok: boolean }>("/accounts", {
      method: "POST",
      body: JSON.stringify({ name: "BPI" }),
    });

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe("/api/v1/accounts");
    const headers = calledInit.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer jwt-test-token");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("omits Content-Type for FormData uploads so the browser sets the multipart boundary", async () => {
    setAuthToken("jwt-csv-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ imported: 2, skippedDuplicates: 0 }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const formData = new FormData();
    formData.append(
      "file",
      new Blob(["date,amount,merchant\n"], { type: "text/csv" }),
      "test.csv",
    );

    await apiRequest("/accounts/acc-1/import-csv", {
      method: "POST",
      body: formData,
    });

    const [, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = calledInit.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer jwt-csv-token");
    expect(headers.has("Content-Type")).toBe(false);
  });

  it("returns undefined on 204 No Content without attempting JSON parsing", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await apiRequest<void>("/transactions/tx-1", {
      method: "DELETE",
    });
    expect(res).toBeUndefined();
  });

  it("normalizes backend validation errors (including CSV row errors) and network errors into ApiClientError", async () => {
    const fetchValidation = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid CSV row detected",
            details: [
              {
                row: 3,
                field: "date",
                reason: "Invalid calendar date '2026-02-30'",
              },
            ],
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchValidation);

    await expect(
      apiRequest("/accounts/acc-1/import-csv", { method: "POST" }),
    ).rejects.toMatchObject({
      name: "ApiClientError",
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid CSV row detected",
      isNetworkError: false,
      details: [
        { row: 3, field: "date", reason: "Invalid calendar date '2026-02-30'" },
      ],
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    await expect(apiRequest("/accounts")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 0,
      code: "NETWORK_ERROR",
      isNetworkError: true,
    });
  });

  it("triggers unauthorized listener on 401 only when an authenticated token was sent", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    setAuthToken("existing-token");

    const loginFetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHORIZED", message: "Invalid email or password" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", loginFetchMock);

    await expect(
      apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "demo@moneyshift.local",
          password: "wrong",
        }),
        skipAuth: true,
      }),
    ).rejects.toMatchObject({
      name: "ApiClientError",
      status: 401,
    });
    expect(onUnauthorized).not.toHaveBeenCalled();

    const meFetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHORIZED", message: "Expired" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", meFetchMock);

    await expect(apiRequest("/auth/me")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 401,
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
