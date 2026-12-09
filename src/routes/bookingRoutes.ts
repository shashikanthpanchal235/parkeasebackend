import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import * as bookingController from "../controllers/bookingController.js";

const router = Router();

const createBookingSchema = z.object({
  holdId: z.string().optional(),
  lotId: z.string().optional(),
  slotId: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  vehicleType: z.enum(["Bike", "Car", "SUV", "EV"]).optional(),
  vehicleNumber: z.string().min(4, "Please enter your vehicle number"),
  paymentMethod: z.enum(["UPI", "Card", "NetBanking", "Wallet"]).default("UPI"),
  promoCode: z.string().optional(),
});

const extendSchema = z.object({
  extraHours: z.number().int().min(1).max(24),
  confirmImmediately: z.boolean().optional(),
});

const confirmExtendSchema = z.object({
  extraHours: z.number().int().min(1).max(24),
  orderId: z.string().min(1),
  paymentId: z.string().min(1),
  signature: z.string().min(1),
});

router.use(requireAuth);

router.get("/", asyncHandler(bookingController.listMyBookingsHandler));
router.post("/", validateBody(createBookingSchema), asyncHandler(bookingController.createBookingHandler));
router.get("/:bookingId", asyncHandler(bookingController.getBookingHandler));
router.get("/:bookingId/ticket.pdf", asyncHandler(bookingController.downloadTicketPdfHandler));
router.post("/:bookingId/extend", validateBody(extendSchema), asyncHandler(bookingController.extendBookingHandler));
router.post(
  "/:bookingId/extend/confirm",
  validateBody(confirmExtendSchema),
  asyncHandler(bookingController.confirmExtensionHandler),
);
router.post("/:bookingId/cancel", asyncHandler(bookingController.cancelBookingHandler));

export default router;
