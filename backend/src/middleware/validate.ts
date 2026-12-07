import { NextFunction, Request, Response } from "express";
import { ZodSchema } from "zod";
import { ValidationError } from "../shared/errors";

type RequestPart = "body" | "query" | "params";

export function validate<T>(schema: ZodSchema<T>, part: RequestPart = "body") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[part]);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join(".") || part,
        reason: issue.message,
      }));
      next(new ValidationError("Request validation failed", details));
      return;
    }

    // Overwrite with sanitized/transformed data (e.g., trimmed & lowercased email)
    req[part] = result.data as Request[typeof part];
    next();
  };
}
