import mongoose, { Document, Schema, Types } from "mongoose";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "active"
  | "completed"
  | "cancelled"
  | "expired";

export interface IBooking extends Document {
  bookingId: string;
  transactionId?: string;
  user: Types.ObjectId;
  lot: Types.ObjectId;
  slot: Types.ObjectId;
  floor: string;
  slotCode: string;
  vehicleType: "Bike" | "Car" | "SUV" | "EV";
  vehicleNumber: string;
  startTime: Date;
  endTime: Date;
  status: BookingStatus;
  pricing: {
    hourlyRate: number;
    dailyCap: number;
    hours: number;
    baseAmount: number;
    discountAmount: number;
    gstRate: number;
    gstAmount: number;
    convenienceFee: number;
    totalAmount: number;
  };
  promoCode?: string;
  payment: {
    provider: "mock" | "razorpay";
    method: "UPI" | "Card" | "NetBanking" | "Wallet";
    orderId?: string;
    paymentId?: string;
    signature?: string;
    status: "pending" | "paid" | "failed" | "refunded";
    paidAt?: Date;
    refundId?: string;
    refundAmount?: number;
    refundedAt?: Date;
  };
  qrData: string;
  checkedInAt?: Date;
  checkedOutAt?: Date;
  cancelledAt?: Date;
  cancellationReason?: string;
  reminderSent: boolean;
  expiryWarningSent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const BookingSchema = new Schema<IBooking>(
  {
    bookingId: { type: String, required: true, unique: true, index: true },
    transactionId: { type: String, sparse: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    lot: { type: Schema.Types.ObjectId, ref: "Lot", required: true, index: true },
    slot: { type: Schema.Types.ObjectId, ref: "Slot", required: true, index: true },
    floor: { type: String, required: true },
    slotCode: { type: String, required: true },
    vehicleType: {
      type: String,
      enum: ["Bike", "Car", "SUV", "EV"],
      default: "Car",
    },
    vehicleNumber: { type: String, required: true, trim: true, uppercase: true },
    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["pending", "confirmed", "active", "completed", "cancelled", "expired"],
      default: "pending",
      index: true,
    },
    pricing: {
      hourlyRate: { type: Number, required: true },
      dailyCap: { type: Number, required: true },
      hours: { type: Number, required: true },
      baseAmount: { type: Number, required: true },
      discountAmount: { type: Number, default: 0 },
      gstRate: { type: Number, default: 15 },
      gstAmount: { type: Number, required: true },
      convenienceFee: { type: Number, required: true },
      totalAmount: { type: Number, required: true },
    },
    promoCode: { type: String, uppercase: true, trim: true },
    payment: {
      provider: { type: String, enum: ["mock", "razorpay"], default: "mock" },
      method: {
        type: String,
        enum: ["UPI", "Card", "NetBanking", "Wallet"],
        default: "UPI",
      },
      orderId: { type: String, index: true },
      paymentId: { type: String },
      signature: { type: String },
      status: {
        type: String,
        enum: ["pending", "paid", "failed", "refunded"],
        default: "pending",
      },
      paidAt: { type: Date },
      refundId: { type: String },
      refundAmount: { type: Number },
      refundedAt: { type: Date },
    },
    qrData: { type: String, required: true },
    checkedInAt: { type: Date },
    checkedOutAt: { type: Date },
    cancelledAt: { type: Date },
    cancellationReason: { type: String },
    reminderSent: { type: Boolean, default: false },
    expiryWarningSent: { type: Boolean, default: false },
  },
  { timestamps: true },
);

BookingSchema.index({ slot: 1, status: 1, startTime: 1, endTime: 1 });
BookingSchema.index({ lot: 1, startTime: 1, status: 1 });
BookingSchema.index({ user: 1, status: 1, startTime: -1 });

export const Booking = mongoose.model<IBooking>("Booking", BookingSchema);
