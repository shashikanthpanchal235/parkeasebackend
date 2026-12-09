import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import * as notificationService from "../services/notificationService.js";

export async function listNotificationsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const items = await notificationService.getUserNotifications(String(req.user!._id));
  const unreadCount = items.filter((n) => !n.read).length;
  res.json({
    success: true,
    data: {
      notifications: items.map((n) => ({
        id: String(n._id),
        type: n.type,
        title: n.title,
        message: n.message,
        bookingId: n.bookingId,
        read: n.read,
        createdAt: n.createdAt,
      })),
      unreadCount,
    },
  });
}

export async function markReadHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  await notificationService.markNotificationRead(String(req.user!._id), String(req.params.id));
  res.json({ success: true, data: { read: true } });
}

export async function markAllReadHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  await notificationService.markAllNotificationsRead(String(req.user!._id));
  res.json({ success: true, data: { allRead: true } });
}
