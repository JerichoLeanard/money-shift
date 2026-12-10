import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

declare module "express-serve-static-core" {
  interface Request {
    requestId?: string;
  }
}

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incomingId = req.headers["x-request-id"];
  const requestId =
    typeof incomingId === "string" &&
    incomingId.trim().length > 0 &&
    incomingId.length <= 128
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  const startNs = process.hrtime.bigint();

  res.on("finish", () => {
    if (env.nodeEnv === "test") {
      return;
    }

    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const sanitizedPath = req.originalUrl.split("?")[0];

    console.log(
      JSON.stringify({
        level:
          res.statusCode >= 500
            ? "error"
            : res.statusCode >= 400
              ? "warn"
              : "info",
        requestId,
        method: req.method,
        path: sanitizedPath,
        status: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
        timestamp: new Date().toISOString(),
      }),
    );
  });

  next();
}
