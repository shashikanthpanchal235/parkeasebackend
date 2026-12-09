import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User, type IUser, type UserRole } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import type { JwtPayload } from "../services/authService.js";

export interface AuthenticatedRequest extends Request {
  user?: IUser;
}

function extractAccessToken(req: Request): string | null {
  const cookieToken = req.cookies?.accessToken;
  if (cookieToken && typeof cookieToken === "string") {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      return next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.jwtAccessSecret) as JwtPayload;
    } catch {
      return next(new AppError("Invalid or expired access token", 401, "TOKEN_EXPIRED"));
    }

    if (decoded.type !== "access") {
      return next(new AppError("Invalid access token", 401, "UNAUTHORIZED"));
    }

    const user = await User.findById(decoded.sub);
    if (!user || !user.isActive) {
      return next(new AppError("User account not found or disabled", 401, "UNAUTHORIZED"));
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractAccessToken(req);
    if (!token) return next();
    const decoded = jwt.verify(token, env.jwtAccessSecret) as JwtPayload;
    if (decoded.type === "access") {
      const user = await User.findById(decoded.sub);
      if (user && user.isActive) {
        req.user = user;
      }
    }
  } catch {
    // Ignore invalid optional token
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError("You do not have permission to access this resource", 403, "FORBIDDEN"),
      );
    }
    next();
  };
}
