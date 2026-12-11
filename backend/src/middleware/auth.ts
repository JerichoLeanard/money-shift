import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { ForbiddenError, UnauthorizedError } from "../shared/errors";

export type UserRole = "USER" | "ADMIN";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthenticatedUser;
  }
}

interface JwtTokenPayload {
  sub?: string;
  email?: string;
  role?: UserRole;
}

export function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next(new UnauthorizedError("Missing or malformed Authorization header"));
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    next(new UnauthorizedError("Missing bearer token"));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as JwtTokenPayload;
    if (!decoded.sub || !decoded.email) {
      next(new UnauthorizedError("Invalid token payload"));
      return;
    }

    req.user = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role === "ADMIN" ? "ADMIN" : "USER",
    };
    next();
  } catch {
    next(new UnauthorizedError("Invalid or expired token"));
  }
}

export function requireAdmin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    next(new UnauthorizedError("Authentication required"));
    return;
  }
  if (req.user.role !== "ADMIN") {
    next(new ForbiddenError("Administrator privileges required"));
    return;
  }
  next();
}
