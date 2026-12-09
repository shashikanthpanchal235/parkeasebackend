import { PromoCode, type IPromoCode } from "../models/PromoCode.js";
import { Lot } from "../models/Lot.js";
import { SlotHold } from "../models/SlotHold.js";
import { AppError } from "../utils/AppError.js";
import { calculateBookingPrice, type VehicleType } from "../utils/pricing.js";

export async function findValidPromo(code: string): Promise<IPromoCode> {
  const normalized = code.trim().toUpperCase();
  const promo = await PromoCode.findOne({ code: normalized, isActive: true });
  if (!promo) {
    throw new AppError("Invalid promo code", 404, "PROMO_INVALID");
  }
  if (promo.expiresAt <= new Date()) {
    throw new AppError("This promo code has expired", 400, "PROMO_EXPIRED");
  }
  if (promo.usedCount >= promo.usageLimit) {
    throw new AppError("Promo code usage limit has been reached", 400, "PROMO_LIMIT_REACHED");
  }
  return promo;
}

export async function validatePromoForHold(params: {
  code: string;
  holdId?: string;
  userId?: string;
  lotId?: string;
  startTime?: string;
  endTime?: string;
  vehicleType?: VehicleType;
}) {
  const promo = await findValidPromo(params.code);

  let lotId = params.lotId;
  let startTime = params.startTime ? new Date(params.startTime) : undefined;
  let endTime = params.endTime ? new Date(params.endTime) : undefined;
  let vehicleType: VehicleType = params.vehicleType || "Car";

  if (params.holdId && params.userId) {
    const hold = await SlotHold.findOne({ _id: params.holdId, user: params.userId });
    if (!hold || hold.expiresAt <= new Date()) {
      throw new AppError("Slot hold has expired", 410, "HOLD_EXPIRED");
    }
    lotId = String(hold.lot);
    startTime = hold.startTime;
    endTime = hold.endTime;
    vehicleType = hold.vehicleType;
  }

  let pricingPreview = null;
  if (lotId && startTime && endTime) {
    const lot = await Lot.findById(lotId);
    if (!lot) {
      throw new AppError("Parking lot not found", 404, "LOT_NOT_FOUND");
    }
    pricingPreview = calculateBookingPrice(lot.pricing, vehicleType, startTime, endTime, {
      discountType: promo.discountType,
      value: promo.value,
      maxDiscount: promo.maxDiscount,
      minOrderAmount: promo.minOrderAmount,
    });
  }

  return {
    promo: {
      code: promo.code,
      description: promo.description,
      discountType: promo.discountType,
      value: promo.value,
      maxDiscount: promo.maxDiscount,
      minOrderAmount: promo.minOrderAmount,
    },
    pricingPreview,
  };
}
