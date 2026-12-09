import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import * as bookingService from "../services/bookingService.js";
import * as promoService from "../services/promoService.js";
import { Booking } from "../models/Booking.js";
import { Lot } from "../models/Lot.js";
import { AppError } from "../utils/AppError.js";
import { generateTicketPdfBuffer } from "../services/pdfService.js";

export async function validatePromoHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await promoService.validatePromoForHold({
    code: req.body.code,
    holdId: req.body.holdId,
    userId: req.user ? String(req.user._id) : undefined,
    lotId: req.body.lotId,
    startTime: req.body.startTime,
    endTime: req.body.endTime,
    vehicleType: req.body.vehicleType,
  });
  res.json({ success: true, data: result });
}

export async function createBookingHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await bookingService.createBookingFromHold({
    userId: String(req.user!._id),
    holdId: req.body.holdId,
    lotId: req.body.lotId,
    slotId: req.body.slotId,
    startTime: req.body.startTime,
    endTime: req.body.endTime,
    vehicleType: req.body.vehicleType,
    vehicleNumber: req.body.vehicleNumber,
    paymentMethod: req.body.paymentMethod || "UPI",
    promoCode: req.body.promoCode,
  });
  res.status(201).json({ success: true, data: result });
}

export async function verifyPaymentHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const booking = await bookingService.verifyBookingPayment({
    userId: String(req.user!._id),
    bookingId: req.body.bookingId,
    orderId: req.body.orderId,
    paymentId: req.body.paymentId,
    signature: req.body.signature,
    simulateFailure: req.body.simulateFailure,
  });
  res.json({ success: true, data: { booking } });
}

export async function webhookHandler(req: Request, res: Response): Promise<void> {
  const signature = String(req.headers["x-razorpay-signature"] || "");
  const rawBody =
    typeof req.body === "string"
      ? req.body
      : Buffer.isBuffer(req.body)
        ? req.body.toString("utf8")
        : JSON.stringify(req.body);
  const parsed = typeof req.body === "object" && !Buffer.isBuffer(req.body) ? req.body : JSON.parse(rawBody);
  const result = await bookingService.handlePaymentWebhook(rawBody, signature, parsed);
  res.json({ success: true, data: result });
}

export async function listMyBookingsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const items = await bookingService.getUserBookings(String(req.user!._id));
  res.json({ success: true, data: { bookings: items } });
}

export async function getBookingHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const booking = await bookingService.getBookingByCode(
    String(req.params.bookingId),
    String(req.user!._id),
    req.user!.role,
  );
  res.json({ success: true, data: { booking } });
}

export async function extendBookingHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await bookingService.extendBooking({
    bookingId: String(req.params.bookingId),
    userId: String(req.user!._id),
    extraHours: Number(req.body.extraHours || 1),
    confirmImmediately: req.body.confirmImmediately,
  });
  res.json({ success: true, data: result });
}

export async function confirmExtensionHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await bookingService.confirmBookingExtension({
    bookingId: String(req.params.bookingId),
    userId: String(req.user!._id),
    extraHours: Number(req.body.extraHours || 1),
    orderId: req.body.orderId,
    paymentId: req.body.paymentId,
    signature: req.body.signature,
  });
  res.json({ success: true, data: result });
}

export async function cancelBookingHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await bookingService.cancelBooking({
    bookingId: String(req.params.bookingId),
    userId: String(req.user!._id),
    role: req.user!.role,
    reason: req.body?.reason,
  });
  res.json({ success: true, data: result });
}

export async function downloadTicketPdfHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const booking = await Booking.findOne({ bookingId: String(req.params.bookingId) });
  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }
  if (String(booking.user) !== String(req.user!._id) && req.user!.role === "user") {
    throw new AppError("Not authorized to download this ticket", 403, "FORBIDDEN");
  }
  const lot = await Lot.findById(booking.lot);
  if (!lot) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }

  const pdfBuffer = await generateTicketPdfBuffer(booking, lot);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="ParkEasy-${booking.bookingId}.pdf"`);
  res.send(pdfBuffer);
}
