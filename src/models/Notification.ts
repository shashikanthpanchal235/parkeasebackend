import mongoose, { Document, Schema, Types } from "mongoose";

export type NotificationType =
  | "booking_confirmed"
  | "booking_reminder"
  | "booking_expiry_warning"
  | "booking_cancelled"
  | "system";

export interface INotification extends Document {
  user: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  bookingId?: string;
  read: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: {
      type: String,
      enum: [
        "booking_confirmed",
        "booking_reminder",
        "booking_expiry_warning",
        "booking_cancelled",
        "system",
      ],
      default: "system",
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    bookingId: { type: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Notification = mongoose.model<INotification>(
  "Notification",
  NotificationSchema,
);
