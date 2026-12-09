import type { CookieOptions, Request, Response } from "express";
import { env } from "../config/env.js";
import * as authService from "../services/authService.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { User } from "../models/User.js";
import { AppError } from "../utils/AppError.js";

function cookieOptions(maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    secure: !env.isDev,
    sameSite: env.isDev ? "lax" : "none",
    maxAge: maxAgeMs,
    path: "/",
  };
}

function setAuthCookies(res: Response, tokens: authService.TokenPair): void {
  res.cookie("accessToken", tokens.accessToken, cookieOptions(15 * 60 * 1000));
  res.cookie("refreshToken", tokens.refreshToken, cookieOptions(7 * 24 * 60 * 60 * 1000));
}

function clearAuthCookies(res: Response): void {
  const clearOpts: CookieOptions = {
    httpOnly: true,
    secure: !env.isDev,
    sameSite: env.isDev ? "lax" : "none",
    path: "/",
  };
  res.clearCookie("accessToken", clearOpts);
  res.clearCookie("refreshToken", clearOpts);
}

export async function sendOtpHandler(req: Request, res: Response): Promise<void> {
  const result = await authService.sendOtp(req.body.identifier, false);
  res.json({ success: true, data: result });
}

export async function resendOtpHandler(req: Request, res: Response): Promise<void> {
  const result = await authService.sendOtp(req.body.identifier, true);
  res.json({ success: true, data: result });
}

export async function verifyOtpHandler(req: Request, res: Response): Promise<void> {
  const { identifier, otp, name } = req.body;
  const { user, tokens } = await authService.verifyOtp(identifier, otp, name);
  setAuthCookies(res, tokens);
  res.json({
    success: true,
    data: {
      user,
      accessToken: tokens.accessToken,
    },
  });
}

export async function googleAuthHandler(req: Request, res: Response): Promise<void> {
  const { user, tokens } = await authService.loginWithGoogle(req.body.idToken);
  setAuthCookies(res, tokens);
  res.json({
    success: true,
    data: {
      user,
      accessToken: tokens.accessToken,
    },
  });
}

export async function refreshHandler(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!token) {
    throw new AppError("Refresh token missing", 401, "NO_REFRESH_TOKEN");
  }
  const { user, tokens } = await authService.refreshAuthTokens(token);
  setAuthCookies(res, tokens);
  res.json({
    success: true,
    data: { user, accessToken: tokens.accessToken },
  });
}

export async function logoutHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
  await authService.logoutUser(req.user ? String(req.user._id) : undefined, refreshToken);
  clearAuthCookies(res);
  res.json({ success: true, data: { message: "Logged out successfully" } });
}

export async function getMeHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
  }
  res.json({ success: true, data: { user: authService.serializeUser(req.user) } });
}

export async function updateMeHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
  }
  const updates: { name?: string; email?: string; phone?: string } = {};
  if (req.body.name !== undefined) updates.name = req.body.name.trim();
  if (req.body.email !== undefined) updates.email = req.body.email.trim().toLowerCase();
  if (req.body.phone !== undefined) {
    const normalized = authService.normalizeIdentifier(req.body.phone);
    if (normalized.channel !== "sms") {
      throw new AppError("Invalid phone number", 400, "INVALID_PHONE");
    }
    updates.phone = normalized.identifier;
  }

  const updated = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });
  if (!updated) {
    throw new AppError("User not found", 404, "NOT_FOUND");
  }
  res.json({ success: true, data: { user: authService.serializeUser(updated) } });
}
