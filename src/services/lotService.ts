import { Types } from "mongoose";
import { Lot, type ILot } from "../models/Lot.js";
import { Slot } from "../models/Slot.js";
import { Booking } from "../models/Booking.js";
import { SlotHold } from "../models/SlotHold.js";
import { Review } from "../models/Review.js";
import { AppError } from "../utils/AppError.js";
import { parseTimeWindow } from "../utils/timeWindow.js";
import type { VehicleType } from "../utils/pricing.js";

const BENGALURU_LOCALITIES: Array<{ keywords: string[]; coords: [number, number] }> = [
  { keywords: ["whitefield", "phoenix", "mahadevapura"], coords: [77.697, 12.9968] },
  { keywords: ["devanahalli", "airport", "kempegowda", "t1"], coords: [77.7066, 13.1986] },
  { keywords: ["mg road", "mahatma gandhi", "brigade"], coords: [77.6066, 12.9756] },
  { keywords: ["manipal", "old airport", "hal"], coords: [77.6489, 12.9592] },
  { keywords: ["orion", "rajajinagar", "malleshwaram"], coords: [77.5549, 13.011] },
  { keywords: ["indiranagar", "100 feet", "100ft"], coords: [77.6408, 12.9784] },
  { keywords: ["koramangala"], coords: [77.6245, 12.9352] },
  { keywords: ["hsr"], coords: [77.6387, 12.9121] },
  { keywords: ["electronic city"], coords: [77.6602, 12.8452] },
  { keywords: ["jayanagar"], coords: [77.5838, 12.9308] },
];

const DEFAULT_BLR_COORDS: [number, number] = [77.6305, 12.975];

export function haversineKm(
  [lng1, lat1]: [number, number],
  [lng2, lat2]: [number, number],
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function resolveReferenceCoords(
  location?: string,
  lat?: number,
  lng?: number,
): [number, number] {
  if (typeof lat === "number" && typeof lng === "number" && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    return [lng, lat];
  }
  if (location) {
    const lower = location.toLowerCase();
    for (const loc of BENGALURU_LOCALITIES) {
      if (loc.keywords.some((kw) => lower.includes(kw))) {
        return loc.coords;
      }
    }
  }
  return DEFAULT_BLR_COORDS;
}

export async function getUnavailableSlotIds(
  lotIds: Types.ObjectId[],
  startTime: Date,
  endTime: Date,
): Promise<Map<string, Set<string>>> {
  const now = new Date();
  const [overlappingBookings, activeHolds] = await Promise.all([
    Booking.find({
      lot: { $in: lotIds },
      status: { $in: ["pending", "confirmed", "active"] },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }).select("lot slot"),
    SlotHold.find({
      lot: { $in: lotIds },
      expiresAt: { $gt: now },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    }).select("lot slot"),
  ]);

  const map = new Map<string, Set<string>>();
  for (const id of lotIds) {
    map.set(String(id), new Set());
  }
  for (const b of overlappingBookings) {
    map.get(String(b.lot))?.add(String(b.slot));
  }
  for (const h of activeHolds) {
    map.get(String(h.lot))?.add(String(h.slot));
  }
  return map;
}

export interface SearchLotsQuery {
  location?: string;
  lat?: number;
  lng?: number;
  date?: string;
  entryTime?: string;
  exitTime?: string;
  startTime?: string;
  endTime?: string;
  vehicleType?: VehicleType;
  maxPrice?: number;
  covered?: boolean;
  ev?: boolean;
  cctv?: boolean;
  distanceRange?: "all" | "under1" | "1to3" | "3to5" | "under5";
  sort?: "recommended" | "price_asc" | "distance" | "rating";
  page?: number;
  limit?: number;
}

export async function searchLots(query: SearchLotsQuery) {
  const { startTime, endTime } = parseTimeWindow(query);
  const vehicleType: VehicleType = query.vehicleType || "Car";
  const refCoords = resolveReferenceCoords(query.location, query.lat, query.lng);

  const filter: Record<string, unknown> = {
    approved: true,
    isActive: true,
  };

  if (query.covered === true) filter.covered = true;
  if (query.ev === true) filter.ev = true;
  if (query.cctv === true) filter.cctv = true;

  // Text filter if user entered a non-generic Bengaluru query that didn't match just "Bengaluru"
  const locText = query.location?.trim();
  const isGenericCity =
    !locText ||
    ["bengaluru", "bangalore", "blr", "all"].includes(locText.toLowerCase());

  let lots: ILot[] = [];

  if (!isGenericCity && locText) {
    const regex = new RegExp(locText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const matched = await Lot.find({
      ...filter,
      $or: [{ name: regex }, { area: regex }, { address: regex }],
    });
    // If locality matched coordinates, also include nearby lots within 8 km sorted by distance
    if (matched.length > 0) {
      lots = matched;
    } else {
      lots = await Lot.find(filter);
    }
  } else {
    lots = await Lot.find(filter);
  }

  const lotIds = lots.map((l) => l._id as Types.ObjectId);
  const [slotCountsAgg, unavailableMap] = await Promise.all([
    Slot.aggregate<{ _id: Types.ObjectId; totalAvailablePhysically: number }>([
      { $match: { lot: { $in: lotIds }, status: "available" } },
      { $group: { _id: "$lot", totalAvailablePhysically: { $sum: 1 } } },
    ]),
    getUnavailableSlotIds(lotIds, startTime, endTime),
  ]);

  const physicalMap = new Map(
    slotCountsAgg.map((entry) => [String(entry._id), entry.totalAvailablePhysically]),
  );

  let enriched = lots.map((lot) => {
    const id = String(lot._id);
    const coords = lot.location.coordinates;
    const distanceKm = Number(haversineKm(refCoords, coords).toFixed(1));
    const physicalAvailable = physicalMap.get(id) ?? lot.totalSlots;
    const busyCount = unavailableMap.get(id)?.size ?? 0;
    const availableSlots = Math.max(0, physicalAvailable - busyCount);
    const rate = lot.pricing[vehicleType] || lot.pricing.Car;

    return {
      id,
      name: lot.name,
      area: lot.area,
      address: lot.address,
      city: lot.city,
      location: lot.location,
      coordinates: { lat: coords[1], lng: coords[0] },
      distanceKm,
      distanceText: `${distanceKm} km`,
      images: lot.images,
      image: lot.images[0] || "",
      rating: lot.rating,
      reviewCount: lot.reviewCount,
      covered: lot.covered,
      ev: lot.ev,
      cctv: lot.cctv,
      floors: lot.floors,
      amenities: lot.amenities,
      totalSlots: lot.totalSlots,
      availableSlots,
      hourlyRate: rate.hourly,
      dailyCap: rate.dailyCap,
      pricing: lot.pricing,
      operatingHours: lot.operatingHours,
    };
  });

  if (typeof query.maxPrice === "number" && query.maxPrice < 100) {
    enriched = enriched.filter((l) => l.hourlyRate <= query.maxPrice!);
  }

  if (query.distanceRange && query.distanceRange !== "all") {
    enriched = enriched.filter((l) => {
      if (query.distanceRange === "under1") return l.distanceKm <= 1;
      if (query.distanceRange === "1to3") return l.distanceKm > 1 && l.distanceKm <= 3;
      if (query.distanceRange === "3to5") return l.distanceKm > 3 && l.distanceKm <= 5;
      if (query.distanceRange === "under5") return l.distanceKm <= 5;
      return true;
    });
  }

  const sortBy = query.sort || "recommended";
  enriched.sort((a, b) => {
    if (sortBy === "price_asc") return a.hourlyRate - b.hourlyRate || a.distanceKm - b.distanceKm;
    if (sortBy === "distance") return a.distanceKm - b.distanceKm;
    if (sortBy === "rating") return b.rating - a.rating || b.reviewCount - a.reviewCount;
    // Recommended: combine rating, available slots, and proximity
    const scoreA = a.rating * 10 - a.distanceKm * 0.5 + (a.availableSlots > 0 ? 5 : -20);
    const scoreB = b.rating * 10 - b.distanceKm * 0.5 + (b.availableSlots > 0 ? 5 : -20);
    return scoreB - scoreA;
  });

  const page = Math.max(1, query.page || 1);
  const limit = Math.min(50, Math.max(1, query.limit || 20));
  const total = enriched.length;
  const startIdx = (page - 1) * limit;
  const items = enriched.slice(startIdx, startIdx + limit);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    window: {
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
    },
  };
}

export async function getLotDetails(
  lotId: string,
  options: {
    date?: string;
    entryTime?: string;
    exitTime?: string;
    startTime?: string;
    endTime?: string;
    vehicleType?: VehicleType;
    lat?: number;
    lng?: number;
  } = {},
) {
  const lot = await Lot.findById(lotId);
  if (!lot || !lot.isActive) {
    throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
  }

  const { startTime, endTime } = parseTimeWindow(options);
  const vehicleType: VehicleType = options.vehicleType || "Car";
  const refCoords = resolveReferenceCoords(undefined, options.lat, options.lng);
  const distanceKm = Number(haversineKm(refCoords, lot.location.coordinates).toFixed(1));

  const [slots, unavailableMap, reviews] = await Promise.all([
    Slot.find({ lot: lot._id, status: "available" }).select("_id floor"),
    getUnavailableSlotIds([lot._id as Types.ObjectId], startTime, endTime),
    Review.find({ lot: lot._id })
      .populate("user", "name avatar")
      .sort({ createdAt: -1 })
      .limit(20),
  ]);

  const busySet = unavailableMap.get(String(lot._id)) ?? new Set<string>();
  const floorAvailability: Record<string, number> = {};
  for (const f of lot.floors) floorAvailability[f] = 0;

  let availableSlots = 0;
  for (const slot of slots) {
    if (!busySet.has(String(slot._id))) {
      availableSlots += 1;
      floorAvailability[slot.floor] = (floorAvailability[slot.floor] || 0) + 1;
    }
  }

  const rate = lot.pricing[vehicleType] || lot.pricing.Car;

  return {
    lot: {
      id: String(lot._id),
      name: lot.name,
      area: lot.area,
      address: lot.address,
      city: lot.city,
      location: lot.location,
      coordinates: { lat: lot.location.coordinates[1], lng: lot.location.coordinates[0] },
      distanceKm,
      distanceText: `${distanceKm} km`,
      images: lot.images,
      image: lot.images[0] || "",
      rating: lot.rating,
      reviewCount: lot.reviewCount,
      covered: lot.covered,
      ev: lot.ev,
      cctv: lot.cctv,
      floors: lot.floors,
      amenities: lot.amenities,
      totalSlots: lot.totalSlots,
      availableSlots,
      floorAvailability,
      hourlyRate: rate.hourly,
      dailyCap: rate.dailyCap,
      pricing: lot.pricing,
      operatingHours: lot.operatingHours,
    },
    reviews: reviews.map((r) => {
      const u = r.user as unknown as { _id?: Types.ObjectId; name?: string } | null;
      return {
        id: String(r._id),
        userName: u?.name || "Driver",
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
      };
    }),
  };
}
