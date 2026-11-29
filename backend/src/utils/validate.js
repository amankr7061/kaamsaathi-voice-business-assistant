import { badRequest } from './http.js';

export const ALLOWED_UNITS = ['pcs', 'packet', 'kg', 'g', 'litre', 'ml', 'box', 'dozen'];
export const MAX_AMOUNT_PAISE = 100_000_000; // ₹10,00,000 single entry safety cap
export const MAX_QUANTITY = 100_000;

export function parsePositiveInt(value, fieldName, max = MAX_AMOUNT_PAISE) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0 || num > max) {
    throw badRequest(`${fieldName} must be a positive whole number (<= ${max})`, { [fieldName]: 'invalid' });
  }
  return num;
}

export function parseNonNegativeInt(value, fieldName, max = MAX_AMOUNT_PAISE) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0 || num > max) {
    throw badRequest(`${fieldName} must be a non-negative whole number (<= ${max})`, { [fieldName]: 'invalid' });
  }
  return num;
}

export function parseId(value, fieldName = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    throw badRequest(`Invalid ${fieldName}`, { [fieldName]: 'invalid' });
  }
  return id;
}

export function parseUnit(unit) {
  const clean = typeof unit === 'string' ? unit.trim().toLowerCase() : '';
  if (!ALLOWED_UNITS.includes(clean)) {
    throw badRequest(`Unit must be one of: ${ALLOWED_UNITS.join(', ')}`, { unit: 'invalid' });
  }
  return clean;
}

export function parseIsoDateOrNow(value, fieldName = 'occurredAt') {
  if (value === undefined || value === null || value === '') {
    return new Date().toISOString();
  }
  if (typeof value !== 'string') {
    throw badRequest(`${fieldName} must be a valid ISO date string`, { [fieldName]: 'invalid' });
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw badRequest(`${fieldName} is not a valid date`, { [fieldName]: 'invalid' });
  }
  return new Date(parsed).toISOString();
}

export function parseOptionalString(value, maxLength = 240) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

/**
 * Convert an explicit quantity in a compatible sub-unit into the product's stored unit.
 * Never mixes weight (kg/g), volume (litre/ml), and count (pcs/packet/box/dozen).
 */
export function convertQuantityIfCompatible(quantity, fromUnit, toUnit) {
  if (!fromUnit || fromUnit === toUnit) return { ok: true, quantity };
  if (fromUnit === 'g' && toUnit === 'kg') return { ok: true, quantity: quantity / 1000 };
  if (fromUnit === 'kg' && toUnit === 'g') return { ok: true, quantity: quantity * 1000 };
  if (fromUnit === 'ml' && toUnit === 'litre') return { ok: true, quantity: quantity / 1000 };
  if (fromUnit === 'litre' && toUnit === 'ml') return { ok: true, quantity: quantity * 1000 };
  return {
    ok: false,
    reason: `Cannot convert "${fromUnit}" to "${toUnit}" automatically without an explicit conversion.`,
  };
}
