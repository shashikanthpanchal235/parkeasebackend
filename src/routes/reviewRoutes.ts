import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import * as reviewController from "../controllers/reviewController.js";

const router = Router();

const createReviewSchema = z.object({
  bookingId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(3).max(1000),
});

router.get("/lot/:lotId", asyncHandler(reviewController.getLotReviewsHandler));
router.post(
  "/",
  requireAuth,
  validateBody(createReviewSchema),
  asyncHandler(reviewController.createReviewHandler),
);

export default router;
