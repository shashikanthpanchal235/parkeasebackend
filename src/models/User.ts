import mongoose, { Document, Schema } from "mongoose";

export type UserRole = "user" | "owner" | "admin";

export interface IRefreshTokenEntry {
  tokenHash: string;
  expiresAt: Date;
}

export interface IUser extends Document {
  name: string;
  email?: string;
  phone?: string;
  googleId?: string;
  avatar?: string;
  role: UserRole;
  isActive: boolean;
  refreshTokens: IRefreshTokenEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const RefreshTokenSchema = new Schema<IRefreshTokenEntry>(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: false },
);

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, trim: true, default: "ParkEasy Driver" },
    email: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    phone: { type: String, trim: true, sparse: true, unique: true },
    googleId: { type: String, trim: true, sparse: true, unique: true },
    avatar: { type: String },
    role: { type: String, enum: ["user", "owner", "admin"], default: "user", index: true },
    isActive: { type: Boolean, default: true },
    refreshTokens: { type: [RefreshTokenSchema], default: [] },
  },
  { timestamps: true },
);

export const User = mongoose.model<IUser>("User", UserSchema);
