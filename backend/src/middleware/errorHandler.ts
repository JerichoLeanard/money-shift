import { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { env } from "../config/env";
import { AppError } from "../shared/errors";

function isPayloadTooLargeError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const candidate = err as {
    type?: unknown;
    status?: unknown;
    statusCode?: unknown;
  };
  return (
    candidate.type === "entity.too.large" ||
    candidate.status === 413 ||
    candidate.statusCode === 413
  );
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file exceeds the 2 MB size limit"
        : `File upload error: ${err.message}`;
    res.status(400).json({
      error: {
        code: "UPLOAD_ERROR",
        message,
      },
    });
    return;
  }

  if (isPayloadTooLargeError(err)) {
    res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds the 1 MB size limit",
      },
    });
    return;
  }

  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body",
      },
    });
    return;
  }

  const safeError =
    err instanceof Error
      ? {
          name: err.name,
          message: err.message,
          ...(env.nodeEnv !== "production" ? { stack: err.stack } : {}),
        }
      : { message: "Non-Error value thrown" };

  console.error(
    JSON.stringify({
      level: "error",
      event: "unhandled_error",
      requestId: req.requestId ?? null,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      error: safeError,
      timestamp: new Date().toISOString(),
    }),
  );

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected server error occurred",
    },
  });
}
