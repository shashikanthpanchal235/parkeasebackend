import mongoose, { Document, Schema, Types } from "mongoose";

export interface IReview extends Document {
  lot: Types.ObjectId;
  user: Types.ObjectId;
  booking: Types.ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    lot: { type: Schema.Types.ObjectId, ref: "Lot", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

export const Review = mongoose.model<IReview>("Review", ReviewSchema);
