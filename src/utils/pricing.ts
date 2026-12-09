import { AppError } from "./AppError.js";

export type VehicleType = "Bike" | "Car" | "SUV" | "EV";

export interface VehiclePricingRate {
  hourly: number;
  dailyCap: number;
}

export interface LotPricingMap {
  Bike: VehiclePricingRate;
  Car: VehiclePricingRate;
  SUV: VehiclePricingRate;
  EV: VehiclePricingRate;
}

export interface CalculatedPricing {
  hourlyRate: number;
  dailyCap: number;
  hours: number;
  baseAmount: number;
  discountAmount: number;
  gstRate: number;
  gstAmount: number;
  convenienceFee: number;
  totalAmount: number;
}

export interface PromoDiscountInput {
  discountType: "percent" | "flat";
  value: number;
  maxDiscount?: number;
  minOrderAmount?: number;
}

export const GST_RATE_PERCENT = 15;
export const CONVENIENCE_FEE = 3;

export function calculateDurationHours(startTime: Date, endTime: Date): number {
  const diffMs = endTime.getTime() - startTime.getTime();
  if (diffMs <= 0) {
    throw new AppError("Exit time must be after entry time", 400, "INVALID_TIME_RANGE");
  }
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60)));
}

export function calculateBookingPrice(
  pricing: LotPricingMap,
  vehicleType: VehicleType,
  startTime: Date,
  endTime: Date,
  promo?: PromoDiscountInput | null,
): CalculatedPricing {
  const rate = pricing[vehicleType] || pricing.Car;
  if (!rate) {
    throw new AppError(`Pricing unavailable for vehicle type ${vehicleType}`, 400, "PRICING_NOT_FOUND");
  }

  const hours = calculateDurationHours(startTime, endTime);
  const fullDays = Math.floor(hours / 24);
  const remainderHours = hours % 24;
  const remainderCost = Math.min(remainderHours * rate.hourly, rate.dailyCap);
  const baseAmount = fullDays * rate.dailyCap + remainderCost;

  let discountAmount = 0;
  if (promo) {
    if (promo.minOrderAmount && baseAmount < promo.minOrderAmount) {
      throw new AppError(
        `Minimum parking fee of ₹${promo.minOrderAmount} required for this promo code`,
        400,
        "PROMO_MIN_ORDER_NOT_MET",
      );
    }
    if (promo.discountType === "percent") {
      discountAmount = Math.round((baseAmount * promo.value) / 100);
      if (promo.maxDiscount && promo.maxDiscount > 0) {
        discountAmount = Math.min(discountAmount, promo.maxDiscount);
      }
    } else {
      discountAmount = promo.value;
    }
    discountAmount = Math.min(baseAmount, Math.max(0, Math.round(discountAmount)));
  }

  const taxableAmount = Math.max(0, baseAmount - discountAmount);
  const gstAmount = Math.round((taxableAmount * GST_RATE_PERCENT) / 100);
  const convenienceFee = taxableAmount > 0 ? CONVENIENCE_FEE : 0;
  const totalAmount = taxableAmount + gstAmount + convenienceFee;

  return {
    hourlyRate: rate.hourly,
    dailyCap: rate.dailyCap,
    hours,
    baseAmount,
    discountAmount,
    gstRate: GST_RATE_PERCENT,
    gstAmount,
    convenienceFee,
    totalAmount,
  };
}
