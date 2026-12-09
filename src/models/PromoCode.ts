import mongoose, { Document, Schema } from "mongoose";

export interface IPromoCode extends Document {
  code: string;
  description: string;
  discountType: "percent" | "flat";
  value: number;
  maxDiscount?: number;
  minOrderAmount: number;
  expiresAt: Date;
  usageLimit: number;
  usedCount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PromoCodeSchema = new Schema<IPromoCode>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: "" },
    discountType: { type: String, enum: ["percent", "flat"], required: true },
    value: { type: Number, required: true, min: 1 },
    maxDiscount: { type: Number },
    minOrderAmount: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    usageLimit: { type: Number, default: 1000 },
    usedCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const PromoCode = mongoose.model<IPromoCode>("PromoCode", PromoCodeSchema);
