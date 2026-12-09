import mongoose, { Document, Schema, Types } from "mongoose";

export type SlotPhysicalStatus = "available" | "blocked";

export interface ISlot extends Document {
  lot: Types.ObjectId;
  floor: string;
  slotCode: string;
  row: string;
  number: number;
  isEv: boolean;
  isCovered: boolean;
  isAccessible: boolean;
  vehicleTypes: ("Bike" | "Car" | "SUV" | "EV")[];
  status: SlotPhysicalStatus;
  createdAt: Date;
  updatedAt: Date;
}

const SlotSchema = new Schema<ISlot>(
  {
    lot: { type: Schema.Types.ObjectId, ref: "Lot", required: true, index: true },
    floor: { type: String, required: true, trim: true },
    slotCode: { type: String, required: true, trim: true },
    row: { type: String, required: true, trim: true },
    number: { type: Number, required: true },
    isEv: { type: Boolean, default: false },
    isCovered: { type: Boolean, default: false },
    isAccessible: { type: Boolean, default: false },
    vehicleTypes: {
      type: [String],
      enum: ["Bike", "Car", "SUV", "EV"],
      default: ["Bike", "Car", "SUV", "EV"],
    },
    status: {
      type: String,
      enum: ["available", "blocked"],
      default: "available",
      index: true,
    },
  },
  { timestamps: true },
);

SlotSchema.index({ lot: 1, floor: 1, slotCode: 1 }, { unique: true });

export const Slot = mongoose.model<ISlot>("Slot", SlotSchema);
