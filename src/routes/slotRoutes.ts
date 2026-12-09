import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import * as lotController from "../controllers/lotController.js";

const router = Router();

const holdSchema = z.object({
  lotId: z.string().min(1),
  slotId: z.string().min(1),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  date: z.string().optional(),
  entryTime: z.string().optional(),
  exitTime: z.string().optional(),
  vehicleType: z.enum(["Bike", "Car", "SUV", "EV"]).optional(),
});

router.post(
  "/hold",
  requireAuth,
  validateBody(holdSchema),
  asyncHandler(lotController.createHoldHandler),
);

router.get("/hold/:holdId", requireAuth, asyncHandler(lotController.getHoldHandler));
router.delete("/hold/:holdId", requireAuth, asyncHandler(lotController.releaseHoldHandler));

export default router;
