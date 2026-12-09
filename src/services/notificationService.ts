import { Notification, type NotificationType } from "../models/Notification.js";
import { User } from "../models/User.js";
import { getEmailProvider } from "./emailProvider.js";

export async function notifyUser(params: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  bookingId?: string;
  emailSubject?: string;
  emailBody?: string;
}): Promise<void> {
  await Notification.create({
    user: params.userId,
    type: params.type,
    title: params.title,
    message: params.message,
    bookingId: params.bookingId,
  });

  if (params.emailSubject && params.emailBody) {
    const user = await User.findById(params.userId).select("email name");
    if (user?.email) {
      try {
        await getEmailProvider().sendEmail({
          to: user.email,
          subject: params.emailSubject,
          text: params.emailBody,
        });
      } catch (err) {
        console.error("[Notification] Email send failed:", err);
      }
    }
  }
}

export async function getUserNotifications(userId: string) {
  return Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(30);
}

export async function markNotificationRead(userId: string, notificationId: string) {
  return Notification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { read: true },
    { new: true },
  );
}

export async function markAllNotificationsRead(userId: string) {
  await Notification.updateMany({ user: userId, read: false }, { read: true });
}
