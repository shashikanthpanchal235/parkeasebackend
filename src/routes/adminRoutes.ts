import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import * as adminController from "../controllers/adminController.js";

const router = Router();

const rateSchema = z.object({
  hourly: z.number().min(0).max(5000),
  dailyCap: z.number().min(0).max(50000),
});

const pricingSchema = z.object({
  pricing: z.object({
    Bike: rateSchema,
    Car: rateSchema,
    SUV: rateSchema,
    EV: rateSchema,
  }),
});

const updateUserSchema = z.object({
  role: z.enum(["user", "owner", "admin"]).optional(),
  isActive: z.boolean().optional(),
});

router.use(requireAuth, requireRole("owner", "admin"));

router.get("/lots", asyncHandler(adminController.listLotsHandler));
router.get("/overview", asyncHandler(adminController.overviewHandler));
router.get("/slots", asyncHandler(adminController.slotsHandler));
router.patch("/slots/:slotId/toggle", asyncHandler(adminController.toggleSlotHandler));
router.get("/bookings", asyncHandler(adminController.bookingsHandler));
router.post("/bookings/:bookingId/check-in", asyncHandler(adminController.checkInHandler));
router.post("/bookings/:bookingId/check-out", asyncHandler(adminController.checkOutHandler));
router.patch(
  "/lots/:lotId/pricing",
  validateBody(pricingSchema),
  asyncHandler(adminController.updatePricingHandler),
);
router.get("/analytics", asyncHandler(adminController.analyticsHandler));
router.get("/customers", asyncHandler(adminController.customersHandler));

// Admin-only routes
router.patch(
  "/lots/:lotId/approval",
  requireRole("admin"),
  asyncHandler(adminController.approvalHandler),
);
router.get("/users", requireRole("admin"), asyncHandler(adminController.listUsersHandler));
router.patch(
  "/users/:userId",
  requireRole("admin"),
  validateBody(updateUserSchema),
  asyncHandler(adminController.updateUserHandler),
);

export default router;
