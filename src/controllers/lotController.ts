import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import * as lotService from "../services/lotService.js";
import * as slotService from "../services/slotService.js";
import type { VehicleType } from "../utils/pricing.js";

function toBool(val: unknown): boolean | undefined {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return undefined;
}

function toNum(val: unknown): number | undefined {
  if (val === undefined || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

export async function searchLotsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const q = req.query;
  const result = await lotService.searchLots({
    location: typeof q.location === "string" ? q.location : undefined,
    lat: toNum(q.lat),
    lng: toNum(q.lng),
    date: typeof q.date === "string" ? q.date : undefined,
    entryTime: typeof q.entryTime === "string" ? q.entryTime : undefined,
    exitTime: typeof q.exitTime === "string" ? q.exitTime : undefined,
    startTime: typeof q.startTime === "string" ? q.startTime : undefined,
    endTime: typeof q.endTime === "string" ? q.endTime : undefined,
    vehicleType: typeof q.vehicleType === "string" ? (q.vehicleType as VehicleType) : undefined,
    maxPrice: toNum(q.maxPrice),
    covered: toBool(q.covered),
    ev: toBool(q.ev),
    cctv: toBool(q.cctv),
    distanceRange:
      typeof q.distanceRange === "string"
        ? (q.distanceRange as lotService.SearchLotsQuery["distanceRange"])
        : undefined,
    sort:
      typeof q.sort === "string"
        ? (q.sort as lotService.SearchLotsQuery["sort"])
        : undefined,
    page: toNum(q.page),
    limit: toNum(q.limit),
  });
  res.json({ success: true, data: result });
}

export async function getLotDetailsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const q = req.query;
  const result = await lotService.getLotDetails(String(req.params.id), {
    date: typeof q.date === "string" ? q.date : undefined,
    entryTime: typeof q.entryTime === "string" ? q.entryTime : undefined,
    exitTime: typeof q.exitTime === "string" ? q.exitTime : undefined,
    startTime: typeof q.startTime === "string" ? q.startTime : undefined,
    endTime: typeof q.endTime === "string" ? q.endTime : undefined,
    vehicleType: typeof q.vehicleType === "string" ? (q.vehicleType as VehicleType) : undefined,
    lat: toNum(q.lat),
    lng: toNum(q.lng),
  });
  res.json({ success: true, data: result });
}

export async function getLotSlotsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const q = req.query;
  const result = await slotService.getLotSlots(String(req.params.id), {
    floor: typeof q.floor === "string" ? q.floor : undefined,
    date: typeof q.date === "string" ? q.date : undefined,
    entryTime: typeof q.entryTime === "string" ? q.entryTime : undefined,
    exitTime: typeof q.exitTime === "string" ? q.exitTime : undefined,
    startTime: typeof q.startTime === "string" ? q.startTime : undefined,
    endTime: typeof q.endTime === "string" ? q.endTime : undefined,
    vehicleType: typeof q.vehicleType === "string" ? (q.vehicleType as VehicleType) : undefined,
    userId: req.user ? String(req.user._id) : undefined,
  });
  res.json({ success: true, data: result });
}

export async function createHoldHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await slotService.createSlotHold({
    userId: String(req.user!._id),
    lotId: req.body.lotId,
    slotId: req.body.slotId,
    startTime: req.body.startTime,
    endTime: req.body.endTime,
    date: req.body.date,
    entryTime: req.body.entryTime,
    exitTime: req.body.exitTime,
    vehicleType: req.body.vehicleType,
  });
  res.status(201).json({ success: true, data: result });
}

export async function getHoldHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await slotService.getHoldDetails(String(req.params.holdId), String(req.user!._id));
  res.json({ success: true, data: result });
}

export async function releaseHoldHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  await slotService.releaseSlotHold(String(req.params.holdId), String(req.user!._id));
  res.json({ success: true, data: { released: true } });
}
