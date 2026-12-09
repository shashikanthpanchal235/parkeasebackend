import mongoose, { Document, Schema, Types } from "mongoose";

export interface IVehicleRate {
  hourly: number;
  dailyCap: number;
}

export interface ILot extends Document {
  name: string;
  area: string;
  address: string;
  city: string;
  location: {
    type: "Point";
    coordinates: [number, number]; // [lng, lat]
  };
  images: string[];
  rating: number;
  reviewCount: number;
  covered: boolean;
  ev: boolean;
  cctv: boolean;
  floors: string[];
  amenities: string[];
  totalSlots: number;
  pricing: {
    Bike: IVehicleRate;
    Car: IVehicleRate;
    SUV: IVehicleRate;
    EV: IVehicleRate;
  };
  operatingHours: {
    open: string;
    close: string;
    is24x7: boolean;
  };
  owner?: Types.ObjectId;
  approved: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const VehicleRateSchema = new Schema<IVehicleRate>(
  {
    hourly: { type: Number, required: true, min: 0 },
    dailyCap: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const LotSchema = new Schema<ILot>(
  {
    name: { type: String, required: true, trim: true, index: true },
    area: { type: String, required: true, trim: true, index: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, default: "Bengaluru", trim: true },
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
        required: true,
      },
      coordinates: {
        type: [Number],
        required: true,
      },
    },
    images: { type: [String], default: [] },
    rating: { type: Number, default: 4.5, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    covered: { type: Boolean, default: false, index: true },
    ev: { type: Boolean, default: false, index: true },
    cctv: { type: Boolean, default: true, index: true },
    floors: { type: [String], default: ["Ground Floor"] },
    amenities: { type: [String], default: [] },
    totalSlots: { type: Number, required: true, min: 1 },
    pricing: {
      Bike: { type: VehicleRateSchema, required: true },
      Car: { type: VehicleRateSchema, required: true },
      SUV: { type: VehicleRateSchema, required: true },
      EV: { type: VehicleRateSchema, required: true },
    },
    operatingHours: {
      open: { type: String, default: "00:00" },
      close: { type: String, default: "23:59" },
      is24x7: { type: Boolean, default: true },
    },
    owner: { type: Schema.Types.ObjectId, ref: "User", index: true },
    approved: { type: Boolean, default: true, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

LotSchema.index({ location: "2dsphere" });
LotSchema.index({ name: "text", area: "text", address: "text", city: "text" });

export const Lot = mongoose.model<ILot>("Lot", LotSchema);
