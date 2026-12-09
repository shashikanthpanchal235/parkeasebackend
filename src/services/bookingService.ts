import mongoose, { type ClientSession, Types } from "mongoose";
import QRCode from "qrcode";
import { supportsTransactions } from "../config/db.js";
import { Booking, type IBooking } from "../models/Booking.js";
import { Lot, type ILot } from "../models/Lot.js";
import { Slot } from "../models/Slot.js";
import { SlotHold } from "../models/SlotHold.js";
import { SlotAllocation, getTimeSlices } from "../models/SlotAllocation.js";
import { PromoCode } from "../models/PromoCode.js";
import { Review } from "../models/Review.js";
import { AppError } from "../utils/AppError.js";
import { calculateBookingPrice, type VehicleType } from "../utils/pricing.js";
import { isValidIndianVehicleNumber, normalizeVehicleNumber } from "../utils/vehicle.js";
import { generateBookingId, generateTransactionId } from "../utils/idGenerator.js";
import { findValidPromo } from "./promoService.js";
import { getPaymentProvider } from "./paymentProvider.js";
import { notifyUser } from "./notificationService.js";
import { emitSlotUpdate } from "../sockets/index.js";

async function runAtomic<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
  if (!supportsTransactions()) {
    return fn(undefined);
  }
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export function serializeBooking(
  booking: IBooking,
  lot?: ILot | null,
  options: { qrDataUrl?: string; hasReviewed?: boolean } = {},
) {
  const lotDoc =
    lot ||
    (booking.lot && typeof booking.lot === "object" && "name" in booking.lot
      ? (booking.lot as unknown as ILot)
      : null);

  return {
    id: String(booking._id),
    bookingId: booking.bookingId,
    transactionId: booking.transactionId,
    lotId: lotDoc ? String(lotDoc._id) : String(booking.lot),
    lotName: lotDoc?.name || "Parking Lot",
    lotArea: lotDoc?.area || "",
    lotAddress: lotDoc?.address || "",
    lotImage: lotDoc?.images?.[0] || "",
    lotCoordinates: lotDoc?.location?.coordinates
      ? { lat: lotDoc.location.coordinates[1], lng: lotDoc.location.coordinates[0] }
      : undefined,
    slotId: String(booking.slot),
    floor: booking.floor,
    slotCode: booking.slotCode,
    vehicleType: booking.vehicleType,
    vehicleNumber: booking.vehicleNumber,
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
    status: booking.status,
    pricing: booking.pricing,
    promoCode: booking.promoCode,
    payment: {
      provider: booking.payment.provider,
      method: booking.payment.method,
      orderId: booking.payment.orderId,
      status: booking.payment.status,
      paidAt: booking.payment.paidAt,
      refundId: booking.payment.refundId,
      refundAmount: booking.payment.refundAmount,
    },
    qrData: booking.qrData,
    qrDataUrl: options.qrDataUrl,
    hasReviewed: options.hasReviewed ?? false,
    checkedInAt: booking.checkedInAt,
    checkedOutAt: booking.checkedOutAt,
    cancelledAt: booking.cancelledAt,
    createdAt: booking.createdAt,
  };
}

export async function createBookingFromHold(params: {
  userId: string;
  holdId?: string;
  lotId?: string;
  slotId?: string;
  startTime?: string;
  endTime?: string;
  vehicleType?: VehicleType;
  vehicleNumber: string;
  paymentMethod: "UPI" | "Card" | "NetBanking" | "Wallet";
  promoCode?: string;
}) {
  if (!isValidIndianVehicleNumber(params.vehicleNumber)) {
    throw new AppError(
      "Enter a valid Indian vehicle number (e.g. KA 01 AB 1234)",
      400,
      "INVALID_VEHICLE_NUMBER",
    );
  }
  const vehicleNumber = normalizeVehicleNumber(params.vehicleNumber);

  let lotId: string;
  let slotId: string;
  let startTime: Date;
  let endTime: Date;
  let vehicleType: VehicleType;
  let holdToDeleteId: Types.ObjectId | null = null;

  if (params.holdId) {
    const hold = await SlotHold.findOne({ _id: params.holdId, user: params.userId });
    if (!hold || hold.expiresAt <= new Date()) {
      throw new AppError(
        "Your 10-minute slot hold has expired. Please select a slot again.",
        410,
        "HOLD_EXPIRED",
      );
    }
    lotId = String(hold.lot);
    slotId = String(hold.slot);
    startTime = hold.startTime;
    endTime = hold.endTime;
    vehicleType = hold.vehicleType;
    holdToDeleteId = hold._id as Types.ObjectId;
  } else if (params.lotId && params.slotId && params.startTime && params.endTime) {
    lotId = params.lotId;
    slotId = params.slotId;
    startTime = new Date(params.startTime);
    endTime = new Date(params.endTime);
    vehicleType = params.vehicleType || "Car";
  } else {
    throw new AppError("Either holdId or slot booking details are required", 400, "MISSING_HOLD");
  }

  const lot = await Lot.findById(lotId);
  if (!lot || !lot.isActive) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }

  const slot = await Slot.findOne({ _id: slotId, lot: lot._id });
  if (!slot) {
    throw new AppError("Parking slot not found", 404, "SLOT_NOT_FOUND");
  }
  if (slot.status === "blocked") {
    throw new AppError("This slot is blocked and cannot be booked", 409, "SLOT_BLOCKED");
  }

  let promo = null;
  if (params.promoCode && params.promoCode.trim()) {
    promo = await findValidPromo(params.promoCode);
  }

  const pricing = calculateBookingPrice(
    lot.pricing,
    vehicleType,
    startTime,
    endTime,
    promo
      ? {
          discountType: promo.discountType,
          value: promo.value,
          maxDiscount: promo.maxDiscount,
          minOrderAmount: promo.minOrderAmount,
        }
      : null,
  );

  const bookingCode = generateBookingId();
  const provider = getPaymentProvider();
  const order = await provider.createOrder({
    amountInRupees: pricing.totalAmount,
    receipt: bookingCode,
    notes: {
      bookingId: bookingCode,
      lotName: lot.name,
      slotCode: slot.slotCode,
    },
  });

  const qrPayload = JSON.stringify({
    bookingId: bookingCode,
    lotId: String(lot._id),
    slotCode: slot.slotCode,
    vehicleNumber,
  });

  const slices = getTimeSlices(startTime, endTime);

  const booking = await runAtomic(async (session) => {
    const now = new Date();
    // Ensure no other user holds this slot right now
    const otherHold = await SlotHold.findOne({
      slot: slot._id,
      user: { $ne: params.userId },
      expiresAt: { $gt: now },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }).session(session || null);

    if (otherHold) {
      throw new AppError(
        "Slot is currently held by another user",
        409,
        "SLOT_HELD_BY_OTHER",
      );
    }

    const bookingObjectId = new Types.ObjectId();

    try {
      await SlotAllocation.insertMany(
        slices.map((sliceStart) => ({
          slot: slot._id,
          booking: bookingObjectId,
          sliceStart,
        })),
        { session: session || undefined },
      );
    } catch (err: unknown) {
      if (typeof err === "object" && err !== null && "code" in err && (err as { code?: number }).code === 11000) {
        throw new AppError(
          "This slot is already booked for the selected time window.",
          409,
          "DOUBLE_BOOKING_CONFLICT",
        );
      }
      throw err;
    }

    const [created] = await Booking.create(
      [
        {
          _id: bookingObjectId,
          bookingId: bookingCode,
          user: params.userId,
          lot: lot._id,
          slot: slot._id,
          floor: slot.floor,
          slotCode: slot.slotCode,
          vehicleType,
          vehicleNumber,
          startTime,
          endTime,
          status: "pending",
          pricing,
          promoCode: promo?.code,
          payment: {
            provider: order.provider,
            method: params.paymentMethod,
            orderId: order.orderId,
            status: "pending",
          },
          qrData: qrPayload,
        },
      ],
      { session: session || undefined },
    );

    if (holdToDeleteId) {
      await SlotHold.deleteOne({ _id: holdToDeleteId }).session(session || null);
    }

    return created;
  });

  const qrDataUrl = await QRCode.toDataURL(booking.qrData, { width: 220, margin: 1 });

  return {
    booking: serializeBooking(booking, lot, { qrDataUrl }),
    paymentOrder: order,
  };
}

async function confirmBookingRecord(
  booking: IBooking,
  paymentId: string,
  signature?: string,
): Promise<IBooking> {
  if (booking.status === "confirmed" || booking.status === "active" || booking.status === "completed") {
    return booking;
  }

  booking.status = "confirmed";
  booking.transactionId = booking.transactionId || generateTransactionId();
  booking.payment.paymentId = paymentId;
  booking.payment.signature = signature;
  booking.payment.status = "paid";
  booking.payment.paidAt = new Date();
  await booking.save();

  if (booking.promoCode) {
    await PromoCode.updateOne(
      { code: booking.promoCode },
      { $inc: { usedCount: 1 } },
    );
  }

  emitSlotUpdate(String(booking.lot), {
    slotId: String(booking.slot),
    floor: booking.floor,
    slotCode: booking.slotCode,
    status: "booked",
  });

  const lot = await Lot.findById(booking.lot);
  await notifyUser({
    userId: String(booking.user),
    type: "booking_confirmed",
    title: `Booking confirmed: ${booking.bookingId}`,
    message: `Your spot ${booking.slotCode} (${booking.floor}) at ${lot?.name || "ParkEasy"} is reserved.`,
    bookingId: booking.bookingId,
    emailSubject: `ParkEasy E-Ticket: ${booking.bookingId} at ${lot?.name || "Parking Lot"}`,
    emailBody: `Hi,\n\nYour parking booking ${booking.bookingId} is confirmed!\nLot: ${lot?.name || ""}\nSlot: ${booking.slotCode} (${booking.floor})\nVehicle: ${booking.vehicleNumber}\nTotal Paid: INR ${booking.pricing.totalAmount}\nTransaction ID: ${booking.transactionId}\n\nThank you for parking with ParkEasy!`,
  });

  return booking;
}

export async function verifyBookingPayment(params: {
  userId: string;
  bookingId: string;
  orderId: string;
  paymentId: string;
  signature: string;
  simulateFailure?: boolean;
}) {
  const booking = await Booking.findOne({
    bookingId: params.bookingId,
    user: params.userId,
  });
  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }

  if (booking.payment.orderId !== params.orderId) {
    throw new AppError("Payment order mismatch", 400, "ORDER_MISMATCH");
  }

  if (params.simulateFailure) {
    booking.status = "cancelled";
    booking.payment.status = "failed";
    booking.cancelledAt = new Date();
    booking.cancellationReason = "Payment failed or cancelled by user";
    await booking.save();
    await SlotAllocation.deleteMany({ booking: booking._id });
    emitSlotUpdate(String(booking.lot), {
      slotId: String(booking.slot),
      floor: booking.floor,
      slotCode: booking.slotCode,
      status: "available",
    });
    throw new AppError("Payment failed. The slot has been released.", 402, "PAYMENT_FAILED");
  }

  const provider = getPaymentProvider();
  const valid = provider.verifySignature({
    orderId: params.orderId,
    paymentId: params.paymentId,
    signature: params.signature,
  });

  if (!valid) {
    throw new AppError("Invalid payment signature", 400, "INVALID_PAYMENT_SIGNATURE");
  }

  const confirmed = await confirmBookingRecord(booking, params.paymentId, params.signature);
  const lot = await Lot.findById(confirmed.lot);
  const qrDataUrl = await QRCode.toDataURL(confirmed.qrData, { width: 220, margin: 1 });

  return serializeBooking(confirmed, lot, { qrDataUrl });
}

export async function handlePaymentWebhook(rawBody: string, signature: string, payload: unknown) {
  const provider = getPaymentProvider();
  if (!provider.verifyWebhookSignature(rawBody, signature)) {
    throw new AppError("Invalid webhook signature", 400, "INVALID_WEBHOOK_SIGNATURE");
  }

  const event = payload as {
    event?: string;
    payload?: {
      payment?: {
        entity?: { id?: string; order_id?: string };
      };
    };
  };

  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id) {
    return { received: true };
  }

  const booking = await Booking.findOne({ "payment.orderId": entity.order_id });
  if (!booking) return { received: true };

  if (event.event === "payment.captured" && entity.id) {
    await confirmBookingRecord(booking, entity.id, signature);
  } else if (event.event === "payment.failed" && booking.status === "pending") {
    booking.status = "cancelled";
    booking.payment.status = "failed";
    booking.cancelledAt = new Date();
    booking.cancellationReason = "Payment failed webhook";
    await booking.save();
    await SlotAllocation.deleteMany({ booking: booking._id });
    emitSlotUpdate(String(booking.lot), {
      slotId: String(booking.slot),
      floor: booking.floor,
      slotCode: booking.slotCode,
      status: "available",
    });
  }

  return { received: true };
}

export async function getUserBookings(userId: string) {
  const bookings = await Booking.find({ user: userId })
    .populate("lot")
    .sort({ startTime: -1, createdAt: -1 });

  const bookingIds = bookings.map((b) => b._id);
  const reviews = await Review.find({ booking: { $in: bookingIds } }).select("booking");
  const reviewedSet = new Set(reviews.map((r) => String(r.booking)));

  const results = await Promise.all(
    bookings.map(async (b) => {
      const qrDataUrl = await QRCode.toDataURL(b.qrData, { width: 200, margin: 1 });
      return serializeBooking(b, null, {
        qrDataUrl,
        hasReviewed: reviewedSet.has(String(b._id)),
      });
    }),
  );

  return results;
}

export async function getBookingByCode(bookingId: string, userId: string, role: string) {
  const booking = await Booking.findOne({ bookingId }).populate("lot");
  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }
  if (String(booking.user) !== userId && role === "user") {
    throw new AppError("Not authorized to view this booking", 403, "FORBIDDEN");
  }
  const review = await Review.findOne({ booking: booking._id });
  const qrDataUrl = await QRCode.toDataURL(booking.qrData, { width: 220, margin: 1 });
  return serializeBooking(booking, null, { qrDataUrl, hasReviewed: Boolean(review) });
}

export async function extendBooking(params: {
  bookingId: string;
  userId: string;
  extraHours: number;
  confirmImmediately?: boolean;
}) {
  const booking = await Booking.findOne({ bookingId: params.bookingId, user: params.userId });
  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }
  if (!["confirmed", "active"].includes(booking.status)) {
    throw new AppError("Only confirmed or active bookings can be extended", 400, "INVALID_STATUS");
  }

  const lot = await Lot.findById(booking.lot);
  if (!lot) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }

  const oldEnd = booking.endTime;
  const newEnd = new Date(oldEnd.getTime() + params.extraHours * 60 * 60 * 1000);
  const extraPricing = calculateBookingPrice(lot.pricing, booking.vehicleType, oldEnd, newEnd);
  const newSlices = getTimeSlices(oldEnd, newEnd);
  // Filter out slices already allocated to this exact booking
  const existingSlices = await SlotAllocation.find({
    booking: booking._id,
    sliceStart: { $in: newSlices },
  }).select("sliceStart");
  const existingSet = new Set(existingSlices.map((s) => s.sliceStart));
  const slicesToInsert = newSlices.filter((s) => !existingSet.has(s));

  const provider = getPaymentProvider();
  const order = await provider.createOrder({
    amountInRupees: extraPricing.totalAmount,
    receipt: `${booking.bookingId}-EXT`,
    notes: { bookingId: booking.bookingId, extraHours: String(params.extraHours) },
  });

  if (provider.providerName === "mock" || params.confirmImmediately) {
    await runAtomic(async (session) => {
      try {
        if (slicesToInsert.length > 0) {
          await SlotAllocation.insertMany(
            slicesToInsert.map((sliceStart) => ({
              slot: booking.slot,
              booking: booking._id,
              sliceStart,
            })),
            { session: session || undefined },
          );
        }
      } catch (err: unknown) {
        if (typeof err === "object" && err !== null && "code" in err && (err as { code?: number }).code === 11000) {
          throw new AppError(
            "This slot is booked immediately after your current window and cannot be extended.",
            409,
            "EXTENSION_CONFLICT",
          );
        }
        throw err;
      }

      booking.endTime = newEnd;
      booking.pricing.hours += extraPricing.hours;
      booking.pricing.baseAmount += extraPricing.baseAmount;
      booking.pricing.gstAmount += extraPricing.gstAmount;
      booking.pricing.convenienceFee += extraPricing.convenienceFee;
      booking.pricing.totalAmount += extraPricing.totalAmount;
      await booking.save({ session: session || undefined });
    });

    const qrDataUrl = await QRCode.toDataURL(booking.qrData, { width: 220, margin: 1 });
    return {
      extended: true,
      booking: serializeBooking(booking, lot, { qrDataUrl }),
      extraPricing,
      paymentOrder: order,
    };
  }

  // For real Razorpay checkout: verify availability first before opening Razorpay Checkout
  const conflict = await SlotAllocation.findOne({
    slot: booking.slot,
    booking: { $ne: booking._id },
    sliceStart: { $in: slicesToInsert },
  });
  if (conflict) {
    throw new AppError(
      "This slot is booked immediately after your current window and cannot be extended.",
      409,
      "EXTENSION_CONFLICT",
    );
  }

  return {
    extended: false,
    requiresPayment: true,
    extraHours: params.extraHours,
    newEndTime: newEnd.toISOString(),
    extraPricing,
    paymentOrder: order,
  };
}

export async function confirmBookingExtension(params: {
  bookingId: string;
  userId: string;
  extraHours: number;
  orderId: string;
  paymentId: string;
  signature: string;
}) {
  const provider = getPaymentProvider();
  if (
    !provider.verifySignature({
      orderId: params.orderId,
      paymentId: params.paymentId,
      signature: params.signature,
    })
  ) {
    throw new AppError("Invalid payment signature", 400, "INVALID_PAYMENT_SIGNATURE");
  }

  return extendBooking({
    bookingId: params.bookingId,
    userId: params.userId,
    extraHours: params.extraHours,
    confirmImmediately: true,
  });
}

export async function cancelBooking(params: {
  bookingId: string;
  userId: string;
  role: string;
  reason?: string;
}) {
  const booking = await Booking.findOne({ bookingId: params.bookingId });
  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }
  if (String(booking.user) !== params.userId && params.role === "user") {
    throw new AppError("Not authorized to cancel this booking", 403, "FORBIDDEN");
  }
  if (!["pending", "confirmed"].includes(booking.status)) {
    throw new AppError(
      `Booking cannot be cancelled in '${booking.status}' state`,
      400,
      "CANNOT_CANCEL",
    );
  }

  const now = new Date();
  const msBeforeStart = booking.startTime.getTime() - now.getTime();
  const oneHourMs = 60 * 60 * 1000;

  let refundAmount = 0;
  let refundId: string | undefined;

  if (booking.payment.status === "paid") {
    refundAmount =
      msBeforeStart >= oneHourMs
        ? booking.pricing.totalAmount
        : Math.round(booking.pricing.totalAmount * 0.5);

    if (refundAmount > 0 && booking.payment.paymentId) {
      const provider = getPaymentProvider();
      const refundRes = await provider.refund({
        paymentId: booking.payment.paymentId,
        amountInRupees: refundAmount,
        notes: { bookingId: booking.bookingId },
      });
      refundId = refundRes.refundId;
      booking.payment.status = "refunded";
      booking.payment.refundId = refundId;
      booking.payment.refundAmount = refundAmount;
      booking.payment.refundedAt = now;
    }
  }

  booking.status = "cancelled";
  booking.cancelledAt = now;
  booking.cancellationReason = params.reason || "Cancelled by user";
  await booking.save();

  await SlotAllocation.deleteMany({ booking: booking._id });

  emitSlotUpdate(String(booking.lot), {
    slotId: String(booking.slot),
    floor: booking.floor,
    slotCode: booking.slotCode,
    status: "available",
  });

  const lot = await Lot.findById(booking.lot);
  await notifyUser({
    userId: String(booking.user),
    type: "booking_cancelled",
    title: `Booking cancelled: ${booking.bookingId}`,
    message:
      refundAmount > 0
        ? `Your booking at ${lot?.name || "ParkEasy"} was cancelled. Refund of ₹${refundAmount} initiated.`
        : `Your booking at ${lot?.name || "ParkEasy"} was cancelled.`,
    bookingId: booking.bookingId,
    emailSubject: `ParkEasy Booking Cancelled: ${booking.bookingId}`,
    emailBody: `Hi,\n\nYour booking ${booking.bookingId} at ${lot?.name || ""} (Slot ${booking.slotCode}) has been cancelled.\nRefund Amount: INR ${refundAmount}\nRefund Reference: ${refundId || "N/A"}\n\nRegards,\nParkEasy`,
  });

  const qrDataUrl = await QRCode.toDataURL(booking.qrData, { width: 220, margin: 1 });
  return {
    booking: serializeBooking(booking, lot, { qrDataUrl }),
    refundAmount,
    refundId,
    refundPolicyApplied: msBeforeStart >= oneHourMs ? "full_refund" : "partial_50_percent",
  };
}
