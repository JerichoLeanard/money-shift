import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app";

describe("Security Hardening Controls", () => {
  const app = createApp();

  it("sets Helmet security headers and strips X-Powered-By", async () => {
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("allows configured CORS origins and blocks unauthorized origins", async () => {
    const allowed = await request(app)
      .get("/api/v1/health")
      .set("Origin", "http://localhost:5173");

    expect(allowed.status).toBe(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );

    const blocked = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://evil-phishing-site.example");

    expect(blocked.status).toBe(401);
    expect(blocked.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects oversized JSON payloads exceeding 1 MB", async () => {
    const oversizedPayload = { note: "x".repeat(1_200_000) };

    const res = await request(app)
      .post("/api/v1/auth/login")
      .send(oversizedPayload);

    expect(res.status).toBe(413);
  });

  it("enforces auth rate limiting and returns 429 after threshold", async () => {
    const rateLimitedApp = createApp({
      enableRateLimitInTest: true,
      authRateLimitMax: 2,
    });

    const payload = {
      email: "nobody@moneyshift.local",
      password: "WrongPassword123!",
    };

    const first = await request(rateLimitedApp)
      .post("/api/v1/auth/login")
      .send(payload);
    expect(first.status).toBe(401);

    const second = await request(rateLimitedApp)
      .post("/api/v1/auth/login")
      .send(payload);
    expect(second.status).toBe(401);

    const third = await request(rateLimitedApp)
      .post("/api/v1/auth/login")
      .send(payload);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("AUTH_RATE_LIMIT_EXCEEDED");
  });
});
