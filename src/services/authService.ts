import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env.js";
import { User, type IUser, type UserRole } from "../models/User.js";
import { Otp } from "../models/Otp.js";
import { AppError } from "../utils/AppError.js";
import { generateSixDigitOtp, sha256 } from "../utils/idGenerator.js";
import { getSmsProvider } from "./smsProvider.js";
import { getEmailProvider } from "./emailProvider.js";

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface JwtPayload {
  sub: string;
  role: UserRole;
  type: "access" | "refresh";
}

export function normalizeIdentifier(raw: string): {
  identifier: string;
  channel: "sms" | "email";
} {
  const trimmed = raw.trim();
  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError("Please enter a valid email address", 400, "INVALID_EMAIL");
    }
    return { identifier: email, channel: "email" };
  }

  const digits = trimmed.replace(/[\s\-()]/g, "");
  const normalized = digits.startsWith("+")
    ? digits
    : digits.length === 10
      ? `+91${digits}`
      : `+${digits}`;

  if (!/^\+\d{10,15}$/.test(normalized)) {
    throw new AppError(
      "Please enter a valid 10-digit mobile number or email",
      400,
      "INVALID_PHONE",
    );
  }
  return { identifier: normalized, channel: "sms" };
}

export function signTokens(user: IUser): TokenPair {
  const accessToken = jwt.sign(
    { sub: String(user._id), role: user.role, type: "access" },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn as jwt.SignOptions["expiresIn"] },
  );
  const refreshToken = jwt.sign(
    { sub: String(user._id), role: user.role, type: "refresh" },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn as jwt.SignOptions["expiresIn"] },
  );
  return { accessToken, refreshToken };
}

async function persistRefreshToken(user: IUser, refreshToken: string): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  user.refreshTokens = user.refreshTokens
    .filter((entry) => entry.expiresAt > now)
    .slice(-4);
  user.refreshTokens.push({ tokenHash: sha256(refreshToken), expiresAt });
  await user.save();
}

export function serializeUser(user: IUser) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatar: user.avatar,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export async function sendOtp(rawIdentifier: string, isResend = false) {
  const { identifier, channel } = normalizeIdentifier(rawIdentifier);

  const existing = await Otp.findOne({ identifier }).sort({ createdAt: -1 });
  if (isResend && existing) {
    const elapsed = Date.now() - existing.createdAt.getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      throw new AppError(
        `Please wait ${waitSec}s before requesting another OTP`,
        429,
        "OTP_COOLDOWN",
      );
    }
  }

  await Otp.deleteMany({ identifier });

  const otp = generateSixDigitOtp();
  const otpHash = sha256(`${identifier}:${otp}`);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await Otp.create({
    identifier,
    channel,
    otpHash,
    attempts: 0,
    maxAttempts: 5,
    expiresAt,
  });

  if (channel === "sms") {
    await getSmsProvider().sendOtp(identifier, otp);
  } else {
    await getEmailProvider().sendEmail({
      to: identifier,
      subject: "Your ParkEasy Login OTP",
      text: `Your ParkEasy verification code is ${otp}. It expires in 5 minutes.`,
      html: `<p>Your <strong>ParkEasy</strong> verification code is <strong>${otp}</strong>. It expires in 5 minutes.</p>`,
    });
  }

  return {
    identifier,
    channel,
    expiresInSeconds: OTP_TTL_MS / 1000,
    ...(env.isDev ? { devOtp: otp } : {}),
  };
}

export async function verifyOtp(rawIdentifier: string, otpCode: string, name?: string) {
  const { identifier, channel } = normalizeIdentifier(rawIdentifier);
  const record = await Otp.findOne({ identifier }).sort({ createdAt: -1 });

  if (!record || record.expiresAt <= new Date()) {
    throw new AppError("OTP has expired or was not requested", 400, "OTP_EXPIRED");
  }

  if (record.attempts >= record.maxAttempts) {
    await Otp.deleteMany({ identifier });
    throw new AppError(
      "Too many invalid OTP attempts. Please request a new code.",
      429,
      "OTP_MAX_ATTEMPTS",
    );
  }

  const incomingHash = sha256(`${identifier}:${otpCode.trim()}`);
  if (incomingHash !== record.otpHash) {
    record.attempts += 1;
    await record.save();
    const remaining = Math.max(0, record.maxAttempts - record.attempts);
    throw new AppError(
      `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
      400,
      "INVALID_OTP",
    );
  }

  await Otp.deleteMany({ identifier });

  let user =
    channel === "email"
      ? await User.findOne({ email: identifier })
      : await User.findOne({ phone: identifier });

  if (!user) {
    user = await User.create({
      name: name?.trim() || (channel === "email" ? identifier.split("@")[0] : "ParkEasy Driver"),
      ...(channel === "email" ? { email: identifier } : { phone: identifier }),
      role: "user",
    });
  } else if (!user.isActive) {
    throw new AppError("Account has been deactivated", 403, "ACCOUNT_DISABLED");
  }

  const tokens = signTokens(user);
  await persistRefreshToken(user, tokens.refreshToken);

  return { user: serializeUser(user), tokens };
}

export async function loginWithGoogle(idToken: string) {
  if (!env.googleClientId) {
    throw new AppError(
      "Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID)",
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
    );
  }

  const client = new OAuth2Client(env.googleClientId);
  const ticket = await client
    .verifyIdToken({
      idToken,
      audience: env.googleClientId,
    })
    .catch(() => {
      throw new AppError("Invalid Google ID token", 401, "INVALID_GOOGLE_TOKEN");
    });

  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email) {
    throw new AppError("Google account email could not be verified", 400, "INVALID_GOOGLE_PROFILE");
  }

  let user = await User.findOne({
    $or: [{ googleId: payload.sub }, { email: payload.email.toLowerCase() }],
  });

  if (!user) {
    user = await User.create({
      name: payload.name || payload.email.split("@")[0],
      email: payload.email.toLowerCase(),
      googleId: payload.sub,
      avatar: payload.picture,
      role: "user",
    });
  } else {
    if (!user.isActive) {
      throw new AppError("Account has been deactivated", 403, "ACCOUNT_DISABLED");
    }
    if (!user.googleId) {
      user.googleId = payload.sub;
    }
    if (!user.avatar && payload.picture) {
      user.avatar = payload.picture;
    }
    await user.save();
  }

  const tokens = signTokens(user);
  await persistRefreshToken(user, tokens.refreshToken);

  return { user: serializeUser(user), tokens };
}

export async function refreshAuthTokens(refreshToken: string) {
  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as JwtPayload;
  } catch {
    throw new AppError("Invalid or expired refresh token", 401, "INVALID_REFRESH_TOKEN");
  }

  if (decoded.type !== "refresh") {
    throw new AppError("Invalid token type", 401, "INVALID_REFRESH_TOKEN");
  }

  const user = await User.findById(decoded.sub);
  if (!user || !user.isActive) {
    throw new AppError("User not found or inactive", 401, "UNAUTHORIZED");
  }

  const tokenHash = sha256(refreshToken);
  const match = user.refreshTokens.find(
    (t) => t.tokenHash === tokenHash && t.expiresAt > new Date(),
  );
  if (!match) {
    throw new AppError("Refresh token revoked or expired", 401, "INVALID_REFRESH_TOKEN");
  }

  // Rotate refresh token
  user.refreshTokens = user.refreshTokens.filter((t) => t.tokenHash !== tokenHash);
  const tokens = signTokens(user);
  await persistRefreshToken(user, tokens.refreshToken);

  return { user: serializeUser(user), tokens };
}

export async function logoutUser(userId: string | undefined, refreshToken: string | undefined) {
  if (!userId || !refreshToken) return;
  const tokenHash = sha256(refreshToken);
  await User.findByIdAndUpdate(userId, {
    $pull: { refreshTokens: { tokenHash } },
  });
}
