/**
 * Explicit weight and volume conversions (never mixes weight, volume, and count).
 */
export const CONVERSION_GROUPS = {
  weight: {
    label: 'Weight (kg ↔ g)',
    units: ['kg', 'g'],
    toBase: { kg: 1000, g: 1 }, // base: grams
  },
  volume: {
    label: 'Volume (litre ↔ ml)',
    units: ['litre', 'ml'],
    toBase: { litre: 1000, ml: 1 }, // base: millilitres
  },
};

export function convertMeasurement(value, fromUnit, toUnit) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: 'Enter a valid non-negative quantity.' };
  }
  if (fromUnit === toUnit) {
    return { ok: true, value: num, fromUnit, toUnit };
  }

  for (const group of Object.values(CONVERSION_GROUPS)) {
    if (group.toBase[fromUnit] && group.toBase[toUnit]) {
      const inBase = num * group.toBase[fromUnit];
      const converted = inBase / group.toBase[toUnit];
      return { ok: true, value: converted, fromUnit, toUnit };
    }
  }

  return {
    ok: false,
    error: `Cannot convert ${fromUnit} to ${toUnit}: weight, volume, and count require an explicit unit group.`,
  };
}

export function calculatePriceForQuantity({
  quantity,
  quantityUnit,
  rateRupees,
  rateUnit,
}) {
  const rate = Number(rateRupees);
  if (!Number.isFinite(rate) || rate < 0) {
    return { ok: false, error: 'Enter a valid rate per unit.' };
  }
  const conv = convertMeasurement(quantity, quantityUnit, rateUnit);
  if (!conv.ok) return conv;

  const totalPaise = Math.round(conv.value * rate * 100);
  return {
    ok: true,
    equivalentRateUnits: conv.value,
    totalPaise,
  };
}
