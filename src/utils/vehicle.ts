// Indian vehicle registration number validation:
// Standard format: e.g. KA 01 AB 1234 or KA01AB1234 or KA 01 A 1234 or BH series (22 BH 1234 AA)
const INDIAN_STANDARD_REGEX = /^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{1,4}$/;
const BHARAT_SERIES_REGEX = /^\d{2}\s?BH\s?\d{4}\s?[A-Z]{1,2}$/;

export function normalizeVehicleNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, " ");
}

export function isValidIndianVehicleNumber(raw: string): boolean {
  const cleaned = normalizeVehicleNumber(raw);
  return INDIAN_STANDARD_REGEX.test(cleaned) || BHARAT_SERIES_REGEX.test(cleaned);
}
