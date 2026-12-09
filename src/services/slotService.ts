import { Lot } from "../models/Lot.js";
import { Slot } from "../models/Slot.js";
import { SlotHold } from "../models/SlotHold.js";
import { Booking } from "../models/Booking.js";
import { AppError } from "../utils/AppError.js";
import { parseTimeWindow } from "../utils/timeWindow.js";
import { calculateBookingPrice, type VehicleType } from "../utils/pricing.js";
import { emitSlotUpdate } from "../sockets/index.js";

const HOLD_DURATION_MS = 10 * 60 * 1000;

export async function getLotSlots(
  lotId: string,
  options: {
    floor?: string;
    date?: string;
    entryTime?: string;
    exitTime?: string;
    startTime?: string;
    endTime?: string;
    vehicleType?: VehicleType;
    userId?: string;
  } = {},
) {
  const lot = await Lot.findById(lotId);
  if (!lot || !lot.isActive) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }

  const floor = options.floor || lot.floors[0] || "Ground Floor";
  const { startTime, endTime } = parseTimeWindow(options);
  const vehicleType: VehicleType = options.vehicleType || "Car";
  const now = new Date();

  const slots = await Slot.find({ lot: lot._id, floor }).sort({ row: 1, number: 1 });
  const slotIds = slots.map((s) => s._id);

  const [overlappingBookings, activeHolds] = await Promise.all([
    Booking.find({
      slot: { $in: slotIds },
      status: { $in: ["pending", "confirmed", "active"] },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }).select("slot"),
    SlotHold.find({
      slot: { $in: slotIds },
      expiresAt: { $gt: now },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }).select("slot user expiresAt"),
  ]);

  const bookedSet = new Set(overlappingBookings.map((b) => String(b.slot)));
  const holdMap = new Map(activeHolds.map((h) => [String(h.slot), h]));

  const pricingPreview = calculateBookingPrice(lot.pricing, vehicleType, startTime, endTime);

  const mapped = slots.map((s) => {
    const id = String(s._id);
    const hold = holdMap.get(id);
    const heldByMe = Boolean(hold && options.userId && String(hold.user) === options.userId);
    const heldByOther = Boolean(hold && (!options.userId || String(hold.user) !== options.userId));

    let state: "available" | "booked" | "disabled" | "ev" | "selected" = "available";
    if (s.status === "blocked") {
      state = "disabled";
    } else if (bookedSet.has(id) || heldByOther) {
      state = "booked";
    } else if (heldByMe) {
      state = "selected";
    } else if (s.isEv) {
      state = "ev";
    }

    return {
      id,
      lotId: String(s.lot),
      floor: s.floor,
      slotCode: s.slotCode,
      row: s.row,
      number: s.number,
      isEv: s.isEv,
      isCovered: s.isCovered,
      isAccessible: s.isAccessible,
      physicalStatus: s.status,
      state,
      holdExpiresAt: heldByMe ? hold?.expiresAt : undefined,
      holdId: heldByMe ? String(hold?._id) : undefined,
    };
  });

  return {
    lotId: String(lot._id),
    lotName: lot.name,
    floor,
    floors: lot.floors,
    window: {
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
    },
    pricingPreview,
    slots: mapped,
  };
}

export async function createSlotHold(params: {
  userId: string;
  lotId: string;
  slotId: string;
  startTime?: string;
  endTime?: string;
  date?: string;
  entryTime?: string;
  exitTime?: string;
  vehicleType?: VehicleType;
}) {
  const lot = await Lot.findById(params.lotId);
  if (!lot || !lot.isActive) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }

  const slot = await Slot.findOne({ _id: params.slotId, lot: lot._id });
  if (!slot) {
    throw new AppError("Parking slot not found", 404, "SLOT_NOT_FOUND");
  }
  if (slot.status === "blocked") {
    throw new AppError("This slot is currently blocked by the operator", 409, "SLOT_BLOCKED");
  }

  const { startTime, endTime } = parseTimeWindow(params);
  const vehicleType: VehicleType = params.vehicleType || "Car";
  const now = new Date();

  // Clean up expired holds for this slot
  await SlotHold.deleteMany({ slot: slot._id, expiresAt: { $lte: now } });

  const [overlappingBooking, otherHold] = await Promise.all([
    Booking.findOne({
      slot: slot._id,
      status: { $in: ["pending", "confirmed", "active"] },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }),
    SlotHold.findOne({
      slot: slot._id,
      user: { $ne: params.userId },
      expiresAt: { $gt: now },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }),
  ]);

  if (overlappingBooking || otherHold) {
    throw new AppError(
      "This slot was just reserved by another driver. Please pick another slot.",
      409,
      "SLOT_UNAVAILABLE",
    );
  }

  // Release any previous holds owned by this user so they only hold one slot at a time
  const previousHolds = await SlotHold.find({ user: params.userId });
  if (previousHolds.length > 0) {
    await SlotHold.deleteMany({ user: params.userId });
    for (const prev of previousHolds) {
      if (String(prev.slot) !== String(slot._id)) {
        emitSlotUpdate(String(prev.lot), {
          slotId: String(prev.slot),
          floor: prev.floor,
          slotCode: prev.slotCode,
          status: "available",
        });
      }
    }
  }

  const expiresAt = new Date(Date.now() + HOLD_DURATION_MS);
  const hold = await SlotHold.create({
    lot: lot._id,
    slot: slot._id,
    user: params.userId,
    floor: slot.floor,
    slotCode: slot.slotCode,
    vehicleType,
    startTime,
    endTime,
    expiresAt,
  });

  emitSlotUpdate(String(lot._id), {
    slotId: String(slot._id),
    floor: slot.floor,
    slotCode: slot.slotCode,
    status: "held",
    userId: params.userId,
  });

  const pricingPreview = calculateBookingPrice(lot.pricing, vehicleType, startTime, endTime);

  return {
    hold: {
      id: String(hold._id),
      lotId: String(lot._id),
      lotName: lot.name,
      lotArea: lot.area,
      lotImage: lot.images[0] || "",
      slotId: String(slot._id),
      floor: slot.floor,
      slotCode: slot.slotCode,
      vehicleType,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      expiresAt: expiresAt.toISOString(),
    },
    pricingPreview,
  };
}

export async function getHoldDetails(holdId: string, userId: string) {
  const hold = await SlotHold.findOne({ _id: holdId, user: userId });
  if (!hold || hold.expiresAt <= new Date()) {
    throw new AppError("Slot hold has expired. Please select a slot again.", 410, "HOLD_EXPIRED");
  }
  const lot = await Lot.findById(hold.lot);
  if (!lot) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }
  const pricingPreview = calculateBookingPrice(
    lot.pricing,
    hold.vehicleType,
    hold.startTime,
    hold.endTime,
  );
  return {
    hold: {
      id: String(hold._id),
      lotId: String(lot._id),
      lotName: lot.name,
      lotArea: lot.area,
      lotImage: lot.images[0] || "",
      slotId: String(hold.slot),
      floor: hold.floor,
      slotCode: hold.slotCode,
      vehicleType: hold.vehicleType,
      startTime: hold.startTime.toISOString(),
      endTime: hold.endTime.toISOString(),
      expiresAt: hold.expiresAt.toISOString(),
    },
    pricingPreview,
  };
}

export async function releaseSlotHold(holdId: string, userId: string) {
  const hold = await SlotHold.findOneAndDelete({ _id: holdId, user: userId });
  if (!hold) return;
  emitSlotUpdate(String(hold.lot), {
    slotId: String(hold.slot),
    floor: hold.floor,
    slotCode: hold.slotCode,
    status: "available",
  });
}
