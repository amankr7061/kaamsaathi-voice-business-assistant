const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatPaise(paise, { showSign = false } = {}) {
  const numeric = Number(paise || 0);
  const absRupees = Math.abs(numeric) / 100;
  const formatted = inrFormatter.format(absRupees);
  if (numeric < 0) return `-₹${formatted}`;
  if (showSign && numeric > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function parseRupeesToPaise(input) {
  if (input === null || input === undefined) return null;
  const cleaned = String(input).replace(/,/g, '').replace(/[₹\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function paiseToRupeesInput(paise) {
  if (paise === null || paise === undefined) return '';
  const num = Number(paise) / 100;
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}
