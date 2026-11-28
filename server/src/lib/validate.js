import { badRequest } from './http.js';

const MAX_PAISE = 100_000_000_000; // ₹100 crore guard against accidental huge input

export function fail(message, fields) {
  throw badRequest(message, fields);
}

export function text(value, field, { min = 1, max = 120, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) fail(`${field} is required`, { [field]: 'required' });
    return null;
  }
  if (typeof value !== 'string') fail(`${field} must be text`, { [field]: 'must be text' });
  const trimmed = value.trim();
  if (trimmed.length < min) fail(`${field} is too short`, { [field]: `min ${min} characters` });
  if (trimmed.length > max) fail(`${field} is too long`, { [field]: `max ${max} characters` });
  return trimmed;
}

export function paise(value, field) {
  if (!Number.isInteger(value)) {
    fail(`${field} must be a whole number of paise`, { [field]: 'integer paise required' });
  }
  if (value <= 0) fail(`${field} must be greater than zero`, { [field]: 'must be > 0' });
  if (value > MAX_PAISE) fail(`${field} is unrealistically large`, { [field]: 'too large' });
  return value;
}

export function nonNegativePaise(value, field) {
  if (!Number.isInteger(value)) {
    fail(`${field} must be a whole number of paise`, { [field]: 'integer paise required' });
  }
  if (value < 0) fail(`${field} cannot be negative`, { [field]: 'must be >= 0' });
  if (value > MAX_PAISE) fail(`${field} is unrealistically large`, { [field]: 'too large' });
  return value;
}

export function integer(value, field, { min = -1_000_000, max = 1_000_000 } = {}) {
  if (!Number.isInteger(value)) {
    fail(`${field} must be a whole number`, { [field]: 'integer required' });
  }
  if (value < min || value > max) {
    fail(`${field} must be between ${min} and ${max}`, { [field]: `range ${min}..${max}` });
  }
  return value;
}

export function isoDate(value, field, { fallbackNow = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (fallbackNow) return new Date().toISOString();
    fail(`${field} is required`, { [field]: 'required' });
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) fail(`${field} is not a valid date`, { [field]: 'invalid date' });
  return new Date(parsed).toISOString();
}

export function optionalText(value, field, options = {}) {
  return text(value, field, { ...options, required: false });
}
