import mongoose, { Document, Schema, Types } from "mongoose";

/**
 * Atomic 15-minute time-slice reservation guard.
 * A unique compound index on { slot, sliceStart } prevents concurrent double-booking
 * across overlapping time windows even under parallel requests.
 */
export interface ISlotAllocation extends Document {
  slot: Types.ObjectId;
  booking: Types.ObjectId;
  sliceStart: number; // Unix epoch 15-minute bucket index
}

const SlotAllocationSchema = new Schema<ISlotAllocation>({
  slot: { type: Schema.Types.ObjectId, ref: "Slot", required: true },
  booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
  sliceStart: { type: Number, required: true },
});

SlotAllocationSchema.index({ slot: 1, sliceStart: 1 }, { unique: true });

export const SLICE_MS = 15 * 60 * 1000;

export function getTimeSlices(startTime: Date, endTime: Date): number[] {
  const firstSlice = Math.floor(startTime.getTime() / SLICE_MS);
  const lastSlice = Math.ceil(endTime.getTime() / SLICE_MS) - 1;
  const slices: number[] = [];
  for (let s = firstSlice; s <= Math.max(firstSlice, lastSlice); s++) {
    slices.push(s);
  }
  return slices;
}

export const SlotAllocation = mongoose.model<ISlotAllocation>(
  "SlotAllocation",
  SlotAllocationSchema,
);
