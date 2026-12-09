import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import * as adminService from "../services/adminService.js";

export async function listLotsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const lots = await adminService.listManagedLots(String(req.user!._id), req.user!.role);
  res.json({ success: true, data: { lots } });
}

export async function overviewHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const week = req.query.week === "last" ? "last" : "this";
  const lotId = typeof req.query.lotId === "string" ? req.query.lotId : undefined;
  const data = await adminService.getAdminOverview(
    String(req.user!._id),
    req.user!.role,
    lotId,
    week,
  );
  res.json({ success: true, data });
}

export async function slotsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const lotId = typeof req.query.lotId === "string" ? req.query.lotId : undefined;
  const floor = typeof req.query.floor === "string" ? req.query.floor : undefined;
  const data = await adminService.getAdminSlots(
    String(req.user!._id),
    req.user!.role,
    lotId,
    floor,
  );
  res.json({ success: true, data });
}

export async function toggleSlotHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.toggleAdminSlot(
    String(req.user!._id),
    req.user!.role,
    String(req.params.slotId),
  );
  res.json({ success: true, data: { slot: data } });
}

export async function bookingsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.getAdminBookings({
    userId: String(req.user!._id),
    role: req.user!.role,
    lotId: typeof req.query.lotId === "string" ? req.query.lotId : undefined,
    search: typeof req.query.search === "string" ? req.query.search : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    page: req.query.page ? Number(req.query.page) : 1,
  });
  res.json({ success: true, data });
}

export async function checkInHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const code = String(req.body?.code || req.params.bookingId || "");
  const data = await adminService.checkInBooking(String(req.user!._id), req.user!.role, code);
  res.json({ success: true, data });
}

export async function checkOutHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const code = String(req.body?.code || req.params.bookingId || "");
  const data = await adminService.checkOutBooking(String(req.user!._id), req.user!.role, code);
  res.json({ success: true, data });
}

export async function updatePricingHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.updateLotPricing(
    String(req.user!._id),
    req.user!.role,
    String(req.params.lotId),
    req.body.pricing,
  );
  res.json({ success: true, data });
}

export async function analyticsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const lotId = typeof req.query.lotId === "string" ? req.query.lotId : undefined;
  const data = await adminService.getAdminAnalytics(String(req.user!._id), req.user!.role, lotId);
  res.json({ success: true, data });
}

export async function customersHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const lotId = typeof req.query.lotId === "string" ? req.query.lotId : undefined;
  const customers = await adminService.getAdminCustomers(
    String(req.user!._id),
    req.user!.role,
    lotId,
  );
  res.json({ success: true, data: { customers } });
}

export async function approvalHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await adminService.setLotApproval(
    String(req.params.lotId),
    Boolean(req.body.approved),
  );
  res.json({ success: true, data: { lot: data } });
}

export async function listUsersHandler(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const users = await adminService.listAllUsers();
  res.json({ success: true, data: { users } });
}

export async function updateUserHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = await adminService.updateUserByAdmin(String(req.params.userId), req.body);
  res.json({ success: true, data: { user } });
}
