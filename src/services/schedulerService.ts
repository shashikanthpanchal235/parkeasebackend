import cron, { type ScheduledTask } from "node-cron";
import { SlotHold } from "../models/SlotHold.js";
import { Booking } from "../models/Booking.js";
import { SlotAllocation } from "../models/SlotAllocation.js";
import { Lot } from "../models/Lot.js";
import { emitSlotUpdate } from "../sockets/index.js";
import { notifyUser } from "./notificationService.js";

let task: ScheduledTask | null = null;

export async function runMaintenanceSweep(): Promise<void> {
  const now = new Date();

  // 1. Release expired slot holds and notify live listeners
  const expiredHolds = await SlotHold.find({ expiresAt: { $lte: now } });
  if (expiredHolds.length > 0) {
    await SlotHold.deleteMany({ _id: { $in: expiredHolds.map((h) => h._id) } });
    for (const h of expiredHolds) {
      emitSlotUpdate(String(h.lot), {
        slotId: String(h.slot),
        floor: h.floor,
        slotCode: h.slotCode,
        status: "available",
      });
    }
  }

  // 2. Expire unpaid pending bookings older than 12 minutes
  const staleCutoff = new Date(now.getTime() - 12 * 60 * 1000);
  const staleBookings = await Booking.find({
    status: "pending",
    createdAt: { $lte: staleCutoff },
  });
  for (const b of staleBookings) {
    b.status = "expired";
    b.payment.status = "failed";
    await b.save();
    await SlotAllocation.deleteMany({ booking: b._id });
    emitSlotUpdate(String(b.lot), {
      slotId: String(b.slot),
      floor: b.floor,
      slotCode: b.slotCode,
      status: "available",
    });
  }

  // 3. Complete past bookings once endTime has passed by 15 minutes
  const finishCutoff = new Date(now.getTime() - 15 * 60 * 1000);
  const finishedBookings = await Booking.find({
    status: { $in: ["confirmed", "active"] },
    endTime: { $lte: finishCutoff },
  });
  for (const b of finishedBookings) {
    b.status = "completed";
    if (!b.checkedOutAt) b.checkedOutAt = b.endTime;
    await b.save();
    await SlotAllocation.deleteMany({ booking: b._id });
  }

  // 4. Send 30-minute pre-entry reminders
  const reminderWindowEnd = new Date(now.getTime() + 30 * 60 * 1000);
  const dueReminders = await Booking.find({
    status: "confirmed",
    reminderSent: false,
    startTime: { $gt: now, $lte: reminderWindowEnd },
  });
  for (const b of dueReminders) {
    b.reminderSent = true;
    await b.save();
    const lot = await Lot.findById(b.lot);
    await notifyUser({
      userId: String(b.user),
      type: "booking_reminder",
      title: `Parking starts in 30 mins: ${b.bookingId}`,
      message: `Reminder: Your slot ${b.slotCode} at ${lot?.name || "ParkEasy"} starts soon.`,
      bookingId: b.bookingId,
      emailSubject: `Reminder: ParkEasy booking ${b.bookingId} starts soon`,
      emailBody: `Hi,\n\nYour parking session ${b.bookingId} at ${lot?.name || ""} (Slot ${b.slotCode}) begins in under 30 minutes.\n\nHave a smooth trip!`,
    });
  }

  // 5. Send 15-minute expiry warnings
  const expiryWindowEnd = new Date(now.getTime() + 15 * 60 * 1000);
  const dueWarnings = await Booking.find({
    status: { $in: ["confirmed", "active"] },
    expiryWarningSent: false,
    endTime: { $gt: now, $lte: expiryWindowEnd },
  });
  for (const b of dueWarnings) {
    b.expiryWarningSent = true;
    await b.save();
    const lot = await Lot.findById(b.lot);
    await notifyUser({
      userId: String(b.user),
      type: "booking_expiry_warning",
      title: `Parking ending soon: ${b.bookingId}`,
      message: `Your session for slot ${b.slotCode} at ${lot?.name || "ParkEasy"} ends in 15 mins. Extend in the app if needed.`,
      bookingId: b.bookingId,
      emailSubject: `ParkEasy Alert: ${b.bookingId} ends in 15 minutes`,
      emailBody: `Hi,\n\nYour parking session ${b.bookingId} at ${lot?.name || ""} (Slot ${b.slotCode}) ends in ~15 minutes. Open ParkEasy to extend your stay if needed.`,
    });
  }
}

export function startScheduler(): void {
  if (task) return;
  task = cron.schedule("* * * * *", () => {
    runMaintenanceSweep().catch((err) => {
      console.error("[Scheduler] Sweep failed:", err);
    });
  });
}

export function stopScheduler(): void {
  if (task) {
    task.stop();
    task = null;
  }
}
