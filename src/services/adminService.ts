import { Types } from "mongoose";
import { Lot } from "../models/Lot.js";
import { Slot } from "../models/Slot.js";
import { Booking } from "../models/Booking.js";
import { SlotAllocation } from "../models/SlotAllocation.js";
import { User, type UserRole } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { emitSlotUpdate } from "../sockets/index.js";

async function getScopedLots(userId: string, role: UserRole) {
  const filter = role === "admin" ? {} : { owner: userId };
  return Lot.find(filter).sort({ createdAt: 1 });
}

async function resolveTargetLotIds(
  userId: string,
  role: UserRole,
  requestedLotId?: string,
): Promise<{ lotIds: Types.ObjectId[]; activeLot: InstanceType<typeof Lot> | null }> {
  const lots = await getScopedLots(userId, role);
  if (lots.length === 0) {
    return { lotIds: [], activeLot: null };
  }
  if (requestedLotId) {
    const match = lots.find((l) => String(l._id) === requestedLotId);
    if (!match) {
      throw new AppError("Lot not found or outside your management scope", 403, "FORBIDDEN");
    }
    return { lotIds: [match._id as Types.ObjectId], activeLot: match };
  }
  return { lotIds: lots.map((l) => l._id as Types.ObjectId), activeLot: lots[0] };
}

export async function listManagedLots(userId: string, role: UserRole) {
  const lots = await getScopedLots(userId, role);
  return lots.map((l) => ({
    id: String(l._id),
    name: l.name,
    area: l.area,
    address: l.address,
    totalSlots: l.totalSlots,
    floors: l.floors,
    pricing: l.pricing,
    approved: l.approved,
    isActive: l.isActive,
  }));
}

export async function getAdminOverview(
  userId: string,
  role: UserRole,
  lotId?: string,
  week: "this" | "last" = "this",
) {
  const { lotIds, activeLot } = await resolveTargetLotIds(userId, role, lotId);
  if (lotIds.length === 0) {
    return {
      activeLot: null,
      kpis: { totalBookings: 0, revenue: 0, occupancyRate: 0, activeUsers: 0 },
      bookingsPerDay: [],
      peakHours: [],
      recentBookings: [],
    };
  }

  const now = new Date();
  const [totalBookings, revenueAgg, distinctUsers, totalSlotsCount, busySlotsCount, recent] =
    await Promise.all([
      Booking.countDocuments({ lot: { $in: lotIds } }),
      Booking.aggregate<{ total: number }>([
        { $match: { lot: { $in: lotIds }, status: { $in: ["confirmed", "active", "completed"] } } },
        { $group: { _id: null, total: { $sum: "$pricing.totalAmount" } } },
      ]),
      Booking.distinct("user", { lot: { $in: lotIds } }),
      Slot.countDocuments({ lot: { $in: lotIds } }),
      Booking.countDocuments({
        lot: { $in: lotIds },
        status: { $in: ["confirmed", "active"] },
        endTime: { $gte: now },
      }),
      Booking.find({ lot: { $in: lotIds } })
        .populate("user", "name phone email")
        .populate("lot", "name")
        .sort({ createdAt: -1 })
        .limit(8),
    ]);

  const blockedCount = await Slot.countDocuments({ lot: { $in: lotIds }, status: "blocked" });
  const occupiedCount = Math.min(totalSlotsCount, busySlotsCount + blockedCount);
  const occupancyRate =
    totalSlotsCount > 0 ? Math.round((occupiedCount / totalSlotsCount) * 100) : 0;

  // Bookings per day (Mon-Sun)
  const dayOffset = week === "last" ? 7 : 0;
  const windowEnd = new Date(now);
  windowEnd.setDate(windowEnd.getDate() - dayOffset);
  windowEnd.setHours(23, 59, 59, 999);
  const windowStart = new Date(windowEnd);
  windowStart.setDate(windowStart.getDate() - 6);
  windowStart.setHours(0, 0, 0, 0);

  const dayBookings = await Booking.find({
    lot: { $in: lotIds },
    startTime: { $gte: windowStart, $lte: windowEnd },
  }).select("startTime");

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayBuckets: Array<{ label: string; count: number }> = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(windowStart);
    d.setDate(windowStart.getDate() + i);
    dayBuckets.push({ label: dayNames[d.getDay()], count: 0 });
  }
  for (const b of dayBookings) {
    const idx = Math.floor(
      (new Date(b.startTime).setHours(0, 0, 0, 0) - windowStart.getTime()) / (24 * 60 * 60 * 1000),
    );
    if (idx >= 0 && idx < 7) {
      dayBuckets[idx].count += 1;
    }
  }
  const maxDayCount = Math.max(1, ...dayBuckets.map((d) => d.count));
  const bookingsPerDay = dayBuckets.map((d) => ({
    label: d.label,
    count: d.count,
    percent: Math.max(12, Math.round((d.count / maxDayCount) * 100)),
  }));

  // Peak hours distribution (8 buckets from 6am to 10pm)
  const allLotBookings = await Booking.find({
    lot: { $in: lotIds },
    status: { $ne: "cancelled" },
  }).select("startTime");
  const hourBuckets = [6, 8, 10, 12, 14, 16, 18, 20].map((hr) => ({
    hour: hr,
    label: hr < 12 ? `${hr}am` : hr === 12 ? "12pm" : `${hr - 12}pm`,
    count: 0,
  }));
  for (const b of allLotBookings) {
    const h = b.startTime.getHours();
    let bestIdx = 0;
    let bestDiff = 99;
    hourBuckets.forEach((hb, i) => {
      const diff = Math.abs(hb.hour - h);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    });
    hourBuckets[bestIdx].count += 1;
  }
  const maxHour = Math.max(1, ...hourBuckets.map((h) => h.count));
  const peakHours = hourBuckets.map((h) => ({
    label: h.label,
    count: h.count,
    percent: Math.max(15, Math.round((h.count / maxHour) * 90)),
  }));

  return {
    activeLot: activeLot
      ? { id: String(activeLot._id), name: activeLot.name, area: activeLot.area }
      : null,
    kpis: {
      totalBookings,
      revenue: revenueAgg[0]?.total || 0,
      occupancyRate,
      activeUsers: distinctUsers.length,
    },
    bookingsPerDay,
    peakHours,
    recentBookings: recent.map((b) => ({
      bookingId: b.bookingId,
      customerName: (b.user as unknown as { name?: string })?.name || "Driver",
      lotName: (b.lot as unknown as { name?: string })?.name || "",
      slotCode: b.slotCode,
      startTime: b.startTime.toISOString(),
      endTime: b.endTime.toISOString(),
      totalAmount: b.pricing.totalAmount,
      status: b.status,
    })),
  };
}

export async function getAdminSlots(userId: string, role: UserRole, lotId?: string, floor?: string) {
  const { activeLot } = await resolveTargetLotIds(userId, role, lotId);
  if (!activeLot) return { lotId: null, floor: "Ground Floor", floors: [], slots: [] };

  const targetFloor = floor || activeLot.floors[0] || "Ground Floor";
  const slots = await Slot.find({ lot: activeLot._id, floor: targetFloor }).sort({
    row: 1,
    number: 1,
  });

  const now = new Date();
  const activeBookings = await Booking.find({
    lot: activeLot._id,
    floor: targetFloor,
    status: { $in: ["confirmed", "active"] },
    startTime: { $lte: now },
    endTime: { $gte: now },
  }).select("slot");
  const activeSlotSet = new Set(activeBookings.map((b) => String(b.slot)));

  return {
    lotId: String(activeLot._id),
    lotName: activeLot.name,
    floor: targetFloor,
    floors: activeLot.floors,
    slots: slots.map((s) => ({
      id: String(s._id),
      slotCode: s.slotCode,
      floor: s.floor,
      status: s.status,
      isOccupiedNow: activeSlotSet.has(String(s._id)),
      isEv: s.isEv,
    })),
  };
}

export async function toggleAdminSlot(userId: string, role: UserRole, slotId: string) {
  const slot = await Slot.findById(slotId);
  if (!slot) throw new AppError("Slot not found", 404, "SLOT_NOT_FOUND");

  await resolveTargetLotIds(userId, role, String(slot.lot));

  slot.status = slot.status === "available" ? "blocked" : "available";
  await slot.save();

  emitSlotUpdate(String(slot.lot), {
    slotId: String(slot._id),
    floor: slot.floor,
    slotCode: slot.slotCode,
    status: slot.status,
  });

  return {
    id: String(slot._id),
    slotCode: slot.slotCode,
    floor: slot.floor,
    status: slot.status,
  };
}

export async function getAdminBookings(params: {
  userId: string;
  role: UserRole;
  lotId?: string;
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const { lotIds } = await resolveTargetLotIds(params.userId, params.role, params.lotId);
  if (lotIds.length === 0) return { items: [], total: 0 };

  const filter: Record<string, unknown> = { lot: { $in: lotIds } };
  if (params.status && params.status !== "all") {
    filter.status = params.status;
  }

  let bookings = await Booking.find(filter)
    .populate("user", "name phone email")
    .populate("lot", "name area")
    .sort({ createdAt: -1 })
    .limit(200);

  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    bookings = bookings.filter((b) => {
      const u = b.user as unknown as { name?: string; phone?: string; email?: string } | null;
      return (
        b.bookingId.toLowerCase().includes(q) ||
        b.vehicleNumber.toLowerCase().includes(q) ||
        b.slotCode.toLowerCase().includes(q) ||
        (u?.name || "").toLowerCase().includes(q) ||
        (u?.phone || "").toLowerCase().includes(q)
      );
    });
  }

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(50, Math.max(1, params.limit || 20));
  const total = bookings.length;
  const items = bookings.slice((page - 1) * limit, page * limit).map((b) => {
    const u = b.user as unknown as { name?: string; phone?: string; email?: string } | null;
    const l = b.lot as unknown as { name?: string } | null;
    return {
      id: String(b._id),
      bookingId: b.bookingId,
      customerName: u?.name || "Driver",
      customerContact: u?.phone || u?.email || "",
      lotName: l?.name || "",
      floor: b.floor,
      slotCode: b.slotCode,
      vehicleType: b.vehicleType,
      vehicleNumber: b.vehicleNumber,
      startTime: b.startTime.toISOString(),
      endTime: b.endTime.toISOString(),
      totalAmount: b.pricing.totalAmount,
      status: b.status,
      checkedInAt: b.checkedInAt,
      checkedOutAt: b.checkedOutAt,
    };
  });

  return { items, total, page, limit };
}

function extractBookingIdFromQrOrCode(input: string): string {
  const trimmed = input.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { bookingId?: string };
      if (parsed.bookingId) return parsed.bookingId;
    } catch {
      // fall through
    }
  }
  return trimmed.toUpperCase();
}

export async function checkInBooking(userId: string, role: UserRole, codeOrQr: string) {
  const bookingId = extractBookingIdFromQrOrCode(codeOrQr);
  const booking = await Booking.findOne({ bookingId });
  if (!booking) throw new AppError(`Booking ${bookingId} not found`, 404, "BOOKING_NOT_FOUND");

  await resolveTargetLotIds(userId, role, String(booking.lot));

  if (booking.status !== "confirmed") {
    throw new AppError(
      `Booking ${bookingId} cannot be checked in from status '${booking.status}'`,
      400,
      "INVALID_CHECKIN_STATUS",
    );
  }

  booking.status = "active";
  booking.checkedInAt = new Date();
  await booking.save();

  emitSlotUpdate(String(booking.lot), {
    slotId: String(booking.slot),
    floor: booking.floor,
    slotCode: booking.slotCode,
    status: "booked",
  });

  return { bookingId: booking.bookingId, status: booking.status, checkedInAt: booking.checkedInAt };
}

export async function checkOutBooking(userId: string, role: UserRole, codeOrQr: string) {
  const bookingId = extractBookingIdFromQrOrCode(codeOrQr);
  const booking = await Booking.findOne({ bookingId });
  if (!booking) throw new AppError(`Booking ${bookingId} not found`, 404, "BOOKING_NOT_FOUND");

  await resolveTargetLotIds(userId, role, String(booking.lot));

  if (!["confirmed", "active"].includes(booking.status)) {
    throw new AppError(
      `Booking ${bookingId} cannot be checked out from status '${booking.status}'`,
      400,
      "INVALID_CHECKOUT_STATUS",
    );
  }

  booking.status = "completed";
  booking.checkedOutAt = new Date();
  await booking.save();

  await SlotAllocation.deleteMany({ booking: booking._id });

  emitSlotUpdate(String(booking.lot), {
    slotId: String(booking.slot),
    floor: booking.floor,
    slotCode: booking.slotCode,
    status: "available",
  });

  return {
    bookingId: booking.bookingId,
    status: booking.status,
    checkedOutAt: booking.checkedOutAt,
  };
}

export async function updateLotPricing(
  userId: string,
  role: UserRole,
  lotId: string,
  pricing: {
    Bike: { hourly: number; dailyCap: number };
    Car: { hourly: number; dailyCap: number };
    SUV: { hourly: number; dailyCap: number };
    EV: { hourly: number; dailyCap: number };
  },
) {
  const { activeLot } = await resolveTargetLotIds(userId, role, lotId);
  if (!activeLot) throw new AppError("Lot not found", 404, "LOT_NOT_FOUND");

  activeLot.pricing = pricing;
  await activeLot.save();
  return { lotId: String(activeLot._id), pricing: activeLot.pricing };
}

export async function getAdminAnalytics(userId: string, role: UserRole, lotId?: string) {
  const { lotIds } = await resolveTargetLotIds(userId, role, lotId);
  if (lotIds.length === 0) return { byVehicle: [], statusBreakdown: [] };

  const [byVehicle, statusBreakdown] = await Promise.all([
    Booking.aggregate([
      { $match: { lot: { $in: lotIds }, status: { $in: ["confirmed", "active", "completed"] } } },
      {
        $group: {
          _id: "$vehicleType",
          bookings: { $sum: 1 },
          revenue: { $sum: "$pricing.totalAmount" },
        },
      },
    ]),
    Booking.aggregate([
      { $match: { lot: { $in: lotIds } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  return {
    byVehicle: byVehicle.map((v) => ({
      vehicleType: v._id,
      bookings: v.bookings,
      revenue: v.revenue,
    })),
    statusBreakdown: statusBreakdown.map((s) => ({ status: s._id, count: s.count })),
  };
}

export async function getAdminCustomers(userId: string, role: UserRole, lotId?: string) {
  const { lotIds } = await resolveTargetLotIds(userId, role, lotId);
  if (lotIds.length === 0) return [];

  const rows = await Booking.aggregate([
    { $match: { lot: { $in: lotIds } } },
    {
      $group: {
        _id: "$user",
        totalBookings: { $sum: 1 },
        totalSpent: {
          $sum: {
            $cond: [
              { $in: ["$status", ["confirmed", "active", "completed"]] },
              "$pricing.totalAmount",
              0,
            ],
          },
        },
        lastBookingAt: { $max: "$createdAt" },
      },
    },
    { $sort: { totalSpent: -1 } },
    { $limit: 50 },
  ]);

  const users = await User.find({ _id: { $in: rows.map((r) => r._id) } }).select(
    "name email phone role",
  );
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  return rows.map((r) => {
    const u = userMap.get(String(r._id));
    return {
      userId: String(r._id),
      name: u?.name || "Driver",
      contact: u?.phone || u?.email || "",
      totalBookings: r.totalBookings,
      totalSpent: r.totalSpent,
      lastBookingAt: r.lastBookingAt,
    };
  });
}

export async function setLotApproval(lotId: string, approved: boolean) {
  const lot = await Lot.findByIdAndUpdate(lotId, { approved }, { new: true });
  if (!lot) throw new AppError("Lot not found", 404, "LOT_NOT_FOUND");
  return { id: String(lot._id), name: lot.name, approved: lot.approved };
}

export async function listAllUsers() {
  const users = await User.find({}).sort({ createdAt: -1 }).limit(100);
  return users.map((u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
  }));
}

export async function updateUserByAdmin(
  userId: string,
  updates: { role?: UserRole; isActive?: boolean },
) {
  const user = await User.findByIdAndUpdate(userId, updates, { new: true });
  if (!user) throw new AppError("User not found", 404, "NOT_FOUND");
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
  };
}
