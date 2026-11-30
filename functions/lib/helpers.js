export const SUPPORTED_LANGUAGES = [
  { code: 'hi', name: 'Hindi', nativeName: 'हिंदी', bcp47: 'hi-IN', speechHint: 'hi-IN' },
  { code: 'en', name: 'English', nativeName: 'English', bcp47: 'en-IN', speechHint: 'en-IN' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN', speechHint: 'bn-IN' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', bcp47: 'or-IN', speechHint: 'or-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN', speechHint: 'te-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN', speechHint: 'ta-IN' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN', speechHint: 'mr-IN' },
];

export const LANGUAGE_MAP = new Map(SUPPORTED_LANGUAGES.map((l) => [l.code, l]));
export const ALLOWED_UNITS = ['pcs', 'packet', 'kg', 'g', 'litre', 'ml', 'box', 'dozen'];
export const SESSION_COOKIE = 'ks_session';

const MARATHI_DEVA = ['आहे', 'नाही', 'मला', 'माझ्या', 'तुम्ही', 'किती', 'दुकान', 'पैसे', 'काय', 'तांदूळ', 'साखर'];
const HINDI_DEVA = ['है', 'नहीं', 'मुझे', 'मेरा', 'आप', 'कितना', 'कितने', 'पैसे', 'रुपये', 'क्या', 'उधार', 'बाकी', 'चावल'];
const HINGLISH_LATIN = ['aaj', 'kal', 'udhaar', 'udhar', 'khata', 'rupaye', 'samaan', 'bech', 'liya', 'diya', 'diye', 'baki', 'kitna', 'kilo', 'chawal', 'doodh', 'kharcha', 'bataye', 'karo', 'yaad', 'jama', 'hisab'];
const MARATHI_LATIN = ['aahe', 'ahe', 'nahi', 'mala', 'mazya', 'kasa', 'kiti', 'dile', 'ghetle', 'tandul', 'sakhar'];

export const OFFLINE_PHRASEBOOK = [
  {
    matches: ['chawal', 'rice', 'चावल', 'तांदूळ', 'চাল', 'ଚାଉଳ', 'బియ్యం', 'அரிசி'],
    translations: {
      hi: '5 किलो चावल का दाम ₹300 है।',
      en: 'The price of 5 kg rice is ₹300.',
      bn: '৫ কেজি চালের দাম ₹৩০০।',
      or: '୫ କେଜି ଚାଉଳର ଦାମ ₹୩୦୦।',
      te: '5 కిలోల బియ్యం ధర ₹300.',
      ta: '5 கிலோ அரிசியின் விலை ₹300.',
      mr: '५ किलो तांदळाची किंमत ₹३०० आहे.',
    },
  },
  {
    matches: ['balance', 'udhaar', 'udhar', 'due', 'बाकी', 'उधार', 'বাকি', 'ବାକି', 'బాకీ', 'பாக்கி'],
    translations: {
      hi: 'कृपया अपना बकाया हिसाब देख लें।',
      en: 'Please check your pending credit balance.',
      bn: 'অনুগ্রহ করে আপনার বাকি হিসাব দেখুন।',
      or: 'ଦୟାକରି ଆପଣଙ୍କ ବାକି ହିସାବ ଦେଖନ୍ତୁ।',
      te: 'దయచేసి మీ బాకీ ఖాతాను చూడండి.',
      ta: 'தயவுசெய்து உங்கள் பாக்கி கணக்கை பார்க்கவும்.',
      mr: 'कृपया तुमची बाकी रक्कम तपासा.',
    },
  },
];

export function detectLanguage(text, hintCode = 'hi') {
  const clean = String(text || '').trim();
  if (!clean) return { code: LANGUAGE_MAP.has(hintCode) ? hintCode : 'hi', confidence: 0, method: 'empty', needsManualSelection: true };

  const counts = {
    bn: (clean.match(/[\u0980-\u09FF]/g) || []).length,
    or: (clean.match(/[\u0B00-\u0B7F]/g) || []).length,
    te: (clean.match(/[\u0C00-\u0C7F]/g) || []).length,
    ta: (clean.match(/[\u0B80-\u0BFF]/g) || []).length,
    deva: (clean.match(/[\u0900-\u097F]/g) || []).length,
    latin: (clean.match(/[A-Za-z]/g) || []).length,
  };
  const top = [['bn', counts.bn], ['or', counts.or], ['te', counts.te], ['ta', counts.ta]].sort((a, b) => b[1] - a[1]);
  if (top[0][1] >= 2) return { code: top[0][0], confidence: 0.96, method: 'script', needsManualSelection: false };

  if (counts.deva >= 2) {
    const mrHits = MARATHI_DEVA.filter((w) => clean.includes(w)).length;
    const hiHits = HINDI_DEVA.filter((w) => clean.includes(w)).length;
    if (mrHits > hiHits) return { code: 'mr', confidence: 0.88, method: 'devanagari_mr', needsManualSelection: false };
    if (hiHits > mrHits) return { code: 'hi', confidence: 0.88, method: 'devanagari_hi', needsManualSelection: false };
    return { code: hintCode === 'mr' ? 'mr' : 'hi', confidence: 0.55, method: 'devanagari_ambiguous', needsManualSelection: true };
  }

  if (counts.latin >= 2) {
    const tokens = clean.toLowerCase().split(/\s+/);
    const mrScore = tokens.filter((t) => MARATHI_LATIN.includes(t)).length;
    const hiScore = tokens.filter((t) => HINGLISH_LATIN.includes(t)).length;
    if (mrScore >= 2 && mrScore > hiScore) return { code: 'mr', confidence: 0.78, method: 'romanized_mr', needsManualSelection: false };
    if (hiScore >= 1) return { code: 'hi', confidence: 0.84, method: 'hinglish', needsManualSelection: false };
    return { code: 'en', confidence: 0.82, method: 'english', needsManualSelection: false };
  }
  return { code: 'hi', confidence: 0.4, method: 'fallback', needsManualSelection: true };
}

export class ApiError extends Error {
  constructor(status, code, message, fields = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function hashPasswordWeb(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `pbkdf2:${bytesToHex(salt)}:${bytesToHex(bits)}`;
}

export async function verifyPasswordWeb(password, stored) {
  if (!stored || !stored.startsWith('pbkdf2:')) return false;
  const [, saltHex, expectedHex] = stored.split(':');
  if (!saltHex || !expectedHex) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: 100000, hash: 'SHA-256' }, key, 256);
  const actualHex = bytesToHex(bits);
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i += 1) diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  return diff === 0;
}

export function generateTokenHex() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256Hex(raw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw || '')));
  return bytesToHex(buf);
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function normalizeUnit(raw = '') {
  const u = String(raw || '').trim().toLowerCase();
  if (['kg', 'kilo', 'kilogram', 'kilograms', 'किलो'].includes(u)) return 'kg';
  if (['g', 'gm', 'gms', 'gram', 'grams', 'ग्राम'].includes(u)) return 'g';
  if (['litre', 'liter', 'litres', 'liters', 'ltr', 'l', 'लीटर'].includes(u)) return 'litre';
  if (['ml', 'millilitre', 'milliliter', 'एमएल'].includes(u)) return 'ml';
  if (['packet', 'packets', 'pkt', 'pkts', 'पैकेट'].includes(u)) return 'packet';
  if (['pcs', 'pc', 'piece', 'pieces', 'पीस'].includes(u)) return 'pcs';
  return u;
}

export function convertQty(qty, fromUnit, toUnit) {
  if (!fromUnit || fromUnit === toUnit) return { ok: true, quantity: qty };
  if (fromUnit === 'g' && toUnit === 'kg') return { ok: true, quantity: qty / 1000 };
  if (fromUnit === 'kg' && toUnit === 'g') return { ok: true, quantity: qty * 1000 };
  if (fromUnit === 'ml' && toUnit === 'litre') return { ok: true, quantity: qty / 1000 };
  if (fromUnit === 'litre' && toUnit === 'ml') return { ok: true, quantity: qty * 1000 };
  return { ok: false, reason: `Cannot convert ${fromUnit} to ${toUnit} automatically.` };
}

export function calculateUnitPrice({ quantity, quantityUnit, ratePaise, rateUnit, discountPercent = 0, discountPaise = 0 }) {
  const qty = Number(quantity);
  const rate = Number(ratePaise);
  const qUnit = normalizeUnit(quantityUnit);
  const rUnit = normalizeUnit(rateUnit || qUnit);
  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: 'Quantity must be greater than zero.' };
  if (!Number.isFinite(rate) || rate < 0) return { ok: false, error: 'Rate must be zero or greater.' };
  const conv = convertQty(qty, qUnit, rUnit);
  if (!conv.ok) return { ok: false, error: conv.reason };
  const subtotalPaise = Math.round(conv.quantity * rate);
  const pct = Number(discountPercent) > 0 ? Math.round((subtotalPaise * Math.min(100, Number(discountPercent))) / 100) : 0;
  const flat = Number(discountPaise) > 0 ? Math.round(Number(discountPaise)) : 0;
  const totalDiscount = Math.min(subtotalPaise, pct + flat);
  const totalPaise = Math.max(0, subtotalPaise - totalDiscount);
  const ratio = qUnit !== rUnit && (qUnit === 'g' || qUnit === 'ml')
    ? `${qty} ÷ 1000 × ₹${(rate / 100).toFixed(2).replace(/\.00$/, '')}`
    : `${conv.quantity} × ₹${(rate / 100).toFixed(2).replace(/\.00$/, '')}`;
  return {
    ok: true,
    quantity: qty,
    quantityUnit: qUnit,
    rateUnit: rUnit,
    ratePaise: Math.round(rate),
    subtotalPaise,
    discountPaise: totalDiscount,
    totalPaise,
    formula: `${ratio} = ₹${(totalPaise / 100).toFixed(2)}`,
  };
}
