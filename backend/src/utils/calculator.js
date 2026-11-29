import { convertQuantityIfCompatible } from './validate.js';

const WORD_NUMBERS = {
  ek: 1,
  one: 1,
  एक: 1,
  do: 2,
  two: 2,
  दो: 2,
  teen: 3,
  three: 3,
  तीन: 3,
  char: 4,
  chaar: 4,
  four: 4,
  चार: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  पांच: 5,
  पाँच: 5,
  chhe: 6,
  six: 6,
  छह: 6,
  saat: 7,
  seven: 7,
  सात: 7,
  aath: 8,
  eight: 8,
  आठ: 8,
  nau: 9,
  nine: 9,
  नौ: 9,
  das: 10,
  ten: 10,
  दस: 10,
  aadha: 0.5,
  half: 0.5,
  आधा: 0.5,
  dedh: 1.5,
  डेढ़: 1.5,
  dhai: 2.5,
  ढाई: 2.5,
};

export function normalizeUnitToken(rawUnit = '') {
  const u = String(rawUnit || '').trim().toLowerCase();
  if (['kg', 'kilo', 'kilogram', 'kilograms', 'किलो'].includes(u)) return 'kg';
  if (['g', 'gm', 'gms', 'gram', 'grams', 'ग्राम'].includes(u)) return 'g';
  if (['litre', 'liter', 'litres', 'liters', 'ltr', 'l', 'लीटर'].includes(u)) return 'litre';
  if (['ml', 'millilitre', 'milliliter', 'एमएल'].includes(u)) return 'ml';
  if (['packet', 'packets', 'pkt', 'pkts', 'पैकेट'].includes(u)) return 'packet';
  if (['pcs', 'pc', 'piece', 'pieces', 'पीस'].includes(u)) return 'pcs';
  if (['box', 'boxes', 'डिब्बा'].includes(u)) return 'box';
  if (['dozen', 'doz', 'दर्जन'].includes(u)) return 'dozen';
  return u;
}

/**
 * Deterministic financial arithmetic for shop calculations.
 * Never relies on AI guesses for math.
 */
export function calculateUnitPrice({
  quantity,
  quantityUnit,
  ratePaise,
  rateUnit,
  discountPercent = 0,
  discountPaise = 0,
}) {
  const qty = Number(quantity);
  const rate = Number(ratePaise);
  const qUnit = normalizeUnitToken(quantityUnit);
  const rUnit = normalizeUnitToken(rateUnit || qUnit);

  if (!Number.isFinite(qty) || qty <= 0) {
    return { ok: false, error: 'Quantity must be greater than zero.' };
  }
  if (!Number.isFinite(rate) || rate < 0) {
    return { ok: false, error: 'Rate must be zero or greater.' };
  }

  const conv = convertQuantityIfCompatible(qty, qUnit, rUnit);
  if (!conv.ok) {
    return { ok: false, error: conv.reason };
  }

  const subtotalPaise = Math.round(conv.quantity * rate);
  const pctDiscount =
    Number(discountPercent) > 0
      ? Math.round((subtotalPaise * Math.min(100, Number(discountPercent))) / 100)
      : 0;
  const flatDiscount = Number(discountPaise) > 0 ? Math.round(Number(discountPaise)) : 0;
  const totalDiscountPaise = Math.min(subtotalPaise, pctDiscount + flatDiscount);
  const totalPaise = Math.max(0, subtotalPaise - totalDiscountPaise);

  const ratioStr =
    qUnit !== rUnit && (qUnit === 'g' || qUnit === 'ml')
      ? `${qty} ÷ 1000 × ₹${(rate / 100).toFixed(2).replace(/\.00$/, '')}`
      : `${conv.quantity} × ₹${(rate / 100).toFixed(2).replace(/\.00$/, '')}`;

  const formula =
    totalDiscountPaise > 0
      ? `${ratioStr} − ₹${(totalDiscountPaise / 100).toFixed(2)} = ₹${(totalPaise / 100).toFixed(2)}`
      : `${ratioStr} = ₹${(totalPaise / 100).toFixed(2)}`;

  return {
    ok: true,
    quantity: qty,
    quantityUnit: qUnit,
    rateUnit: rUnit,
    equivalentRateUnits: conv.quantity,
    ratePaise: Math.round(rate),
    subtotalPaise,
    discountPaise: totalDiscountPaise,
    totalPaise,
    formula,
  };
}

/**
 * Parse spoken/typed calculator questions such as:
 * - "Ek kilo cheeni 45 rupaye ki hai, toh 250 gram kitne ka hoga?"
 * - "50 gram ka rate kitna hoga agar ek kilo ka 200 rupaye hai?"
 */
export function parseCalculatorVoiceQuery(text) {
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();

  // Replace Hindi/English number words before units
  let normalized = lower;
  for (const [word, num] of Object.entries(WORD_NUMBERS)) {
    const re = new RegExp(`(^|\\s)${word}(?=\\s+(?:kilo|kg|gram|g|gm|litre|liter|ml|packet|pcs|rupaye|rupee|rs))`, 'gi');
    normalized = normalized.replace(re, `$1${num}`);
  }

  // Pattern A: "<baseQty> <baseUnit> ... <rate> rupaye ... <targetQty> <targetUnit>"
  // Pattern B: "<targetQty> <targetUnit> ka rate ... <baseQty> <baseUnit> ka <rate> rupaye"
  const unitQtyMatches = [
    ...normalized.matchAll(
      /(\d+(?:\.\d+)?)\s*(kg|kilo|kilogram|g|gm|gram|grams|litre|liter|ltr|ml|packet|pcs|किलो|ग्राम|लीटर|एमएल)\b/gi,
    ),
  ].map((m) => ({
    qty: Number(m[1]),
    unit: normalizeUnitToken(m[2]),
    index: m.index ?? 0,
  }));

  const priceMatches = [
    ...normalized.matchAll(/(?:₹|rs\.?|rupaye|rupees|रुपये)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:₹|rs\.?|rupaye|rupees|रुपये|ki|ka|per)?/gi),
  ]
    .map((m) => ({
      val: Number(m[1].replace(/,/g, '')),
      raw: m[0],
      index: m.index ?? 0,
    }))
    .filter((m) => Number.isFinite(m.val) && m.val > 0);

  if (unitQtyMatches.length >= 2) {
    // Identify which unit pair carries the price (closest number after or near it with rupaye/rs/ki/ka)
    const explicitMoney = [
      ...normalized.matchAll(
        /(?:₹\s*(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupaye|rupee|rs\.?|रुपये))/gi,
      ),
    ].map((m) => ({
      amount: Number((m[1] || m[2]).replace(/,/g, '')),
      index: m.index ?? 0,
    }));

    let rateRupees = explicitMoney[0]?.amount ?? null;
    if (!rateRupees) {
      // Pick the numeric token that is NOT one of the unit quantities
      const nonUnitNum = priceMatches.find(
        (p) => !unitQtyMatches.some((u) => Math.abs(u.index - p.index) <= 2 && u.qty === p.val),
      );
      rateRupees = nonUnitNum?.val ?? null;
    }

    if (rateRupees) {
      const rateIndex = explicitMoney[0]?.index ?? normalized.indexOf(String(rateRupees));
      // The unit pair closest BEFORE or near the rate is the rate base unit; the other is target quantity
      let rateBase = unitQtyMatches[0];
      let target = unitQtyMatches[1];
      const dist0 = Math.abs(unitQtyMatches[0].index - rateIndex);
      const dist1 = Math.abs(unitQtyMatches[1].index - rateIndex);
      if (dist1 < dist0) {
        rateBase = unitQtyMatches[1];
        target = unitQtyMatches[0];
      }

      const perSingleBaseRatePaise = Math.round((rateRupees * 100) / rateBase.qty);
      const calc = calculateUnitPrice({
        quantity: target.qty,
        quantityUnit: target.unit,
        ratePaise: perSingleBaseRatePaise,
        rateUnit: rateBase.unit,
      });

      if (calc.ok) return calc;
    }
  }

  return null;
}
