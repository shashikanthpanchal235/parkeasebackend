import crypto from "crypto";

export function generateBookingId(): string {
  const num = crypto.randomInt(100000, 999999);
  return `PKG-${num}`;
}

export function generateTransactionId(): string {
  const num = crypto.randomInt(1000000, 9999999);
  return `TXN${num}`;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
