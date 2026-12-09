import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validateBody } from "../middleware/validate.js";
import { authRateLimiter } from "../middleware/rateLimit.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import * as authController from "../controllers/authController.js";

const router = Router();

const sendOtpSchema = z.object({
  identifier: z.string().min(3, "Enter your phone number or email"),
});

const verifyOtpSchema = z.object({
  identifier: z.string().min(3),
  otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
  name: z.string().min(1).max(80).optional(),
});

const googleSchema = z.object({
  idToken: z.string().min(10, "Google ID token is required"),
});

const updateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(8).max(20).optional(),
});

router.post(
  "/send-otp",
  authRateLimiter,
  validateBody(sendOtpSchema),
  asyncHandler(authController.sendOtpHandler),
);

router.post(
  "/resend-otp",
  authRateLimiter,
  validateBody(sendOtpSchema),
  asyncHandler(authController.resendOtpHandler),
);

router.post(
  "/verify-otp",
  authRateLimiter,
  validateBody(verifyOtpSchema),
  asyncHandler(authController.verifyOtpHandler),
);

router.post(
  "/google",
  authRateLimiter,
  validateBody(googleSchema),
  asyncHandler(authController.googleAuthHandler),
);

router.post("/refresh", asyncHandler(authController.refreshHandler));
router.post("/logout", optionalAuth, asyncHandler(authController.logoutHandler));
router.get("/me", requireAuth, asyncHandler(authController.getMeHandler));
router.patch(
  "/me",
  requireAuth,
  validateBody(updateProfileSchema),
  asyncHandler(authController.updateMeHandler),
);

export default router;
