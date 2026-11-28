const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Formats integer paise as Indian rupees, e.g. 125050 -> ₹1,250.50 */
export function formatPaise(paise) {
  return inr.format((paise ?? 0) / 100);
}

/** 125050 -> "1,250.50" (no symbol) */
export function rupeesText(paise) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format((paise ?? 0) / 100);
}

/** "1250.50" -> 125050 paise; returns null when not a number. */
export function parseRupeesToPaise(input) {
  if (typeof input === 'number') return Math.round(input * 100);
  const cleaned = String(input ?? '').replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

/** Paise -> value for a number input, e.g. 125050 -> 1250.5 */
export function paiseToInput(paise) {
  return (paise ?? 0) / 100;
}
