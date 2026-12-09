import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import * as bookingController from "../controllers/bookingController.js";

const router = Router();

const verifyPaymentSchema = z.object({
  bookingId: z.string().min(1),
  orderId: z.string().min(1),
  paymentId: z.string().min(1),
  signature: z.string().min(1),
  simulateFailure: z.boolean().optional(),
});

router.post(
  "/verify",
  requireAuth,
  validateBody(verifyPaymentSchema),
  asyncHandler(bookingController.verifyPaymentHandler),
);

router.post("/webhook", asyncHandler(bookingController.webhookHandler));

export default router;
