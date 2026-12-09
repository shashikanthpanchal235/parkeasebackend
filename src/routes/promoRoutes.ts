import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { optionalAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import * as bookingController from "../controllers/bookingController.js";

const router = Router();

const validatePromoSchema = z.object({
  code: z.string().min(2),
  holdId: z.string().optional(),
  lotId: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  vehicleType: z.enum(["Bike", "Car", "SUV", "EV"]).optional(),
});

router.post(
  "/validate",
  optionalAuth,
  validateBody(validatePromoSchema),
  asyncHandler(bookingController.validatePromoHandler),
);

export default router;
