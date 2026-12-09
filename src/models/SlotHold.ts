import mongoose, { Document, Schema, Types } from "mongoose";

export interface ISlotHold extends Document {
  lot: Types.ObjectId;
  slot: Types.ObjectId;
  user: Types.ObjectId;
  floor: string;
  slotCode: string;
  vehicleType: "Bike" | "Car" | "SUV" | "EV";
  startTime: Date;
  endTime: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SlotHoldSchema = new Schema<ISlotHold>(
  {
    lot: { type: Schema.Types.ObjectId, ref: "Lot", required: true, index: true },
    slot: { type: Schema.Types.ObjectId, ref: "Slot", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    floor: { type: String, required: true },
    slotCode: { type: String, required: true },
    vehicleType: {
      type: String,
      enum: ["Bike", "Car", "SUV", "EV"],
      default: "Car",
    },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

SlotHoldSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
SlotHoldSchema.index({ slot: 1, startTime: 1, endTime: 1 });

export const SlotHold = mongoose.model<ISlotHold>("SlotHold", SlotHoldSchema);
