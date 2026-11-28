const NUMBER_WORDS = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  panch: 5,
  paanch: 5,
  chhe: 6,
  che: 6,
  chah: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  pandrah: 15,
  bees: 20,
  pachas: 50,
  pachaas: 50,
  sau: 100,
  hazaar: 1000,
  hazar: 1000,
  hajaar: 1000,
  lakh: 100000,
};

const UNIT_WORDS = new Set([
  'packet',
  'packets',
  'pack',
  'packs',
  'kg',
  'kilo',
  'kilos',
  'litre',
  'liter',
  'litres',
  'ltr',
  'pcs',
  'piece',
  'pieces',
  'dozen',
  'bottle',
  'bottles',
  'pouch',
  'pouches',
]);

const STOP_NAME_WORDS = new Set([
  'aaj',
  'kal',
  'parso',
  'mera',
  'meri',
  'mere',
  'shop',
  'dukaan',
  'dukan',
  'the',
  'please',
  'plz',
  'yaar',
  'bhai',
  'total',
]);

export const INTENT_LABELS = {
  credit_sale: 'Udhaar (credit sale)',
  payment_received: 'Payment mila',
  sale: 'Sale',
  expense: 'Kharcha',
  stock_in: 'Stock add',
  stock_out: 'Stock se sale',
  balance_query: 'Balance pooch',
  sales_query: 'Sale ka total',
  reminder_create: 'Reminder',
  help: 'Madad',
  ambiguous: 'Thoda clear karo',
  unknown: 'Samajh nahi aaya',
};

export const EXAMPLES = [
  'Aaj Ramesh ne 500 rupaye ka samaan udhaar liya',
  'Ramesh ne 200 de diye',
  'Sharma ji ka kitna paisa baaki hai?',
  'Aaj 1200 ki sale hui',
  'Aaj 300 ka transport kharcha',
  'Doodh ke 10 packet stock mein add karo',
  'Kal subah supplier ko call yaad dilana',
];

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[₹]/g, ' ')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/[^\p{L}\p{N}.:\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  return text.split(/\s+/).filter(Boolean);
}

function evalNumberRun(words) {
  let total = 0;
  let current = 0;
  for (const word of words) {
    if (word === 'dedh') {
      current += 1.5;
      continue;
    }
    if (word === 'dhai') {
      current += 2.5;
      continue;
    }
    const value = NUMBER_WORDS[word];
    if (value === undefined) continue;
    if (value >= 100) {
      current = (current || 1) * value;
    } else {
      total += current;
      current = value;
    }
  }
  return total + current;
}

/** Extracts a rupee amount as integer paise. Prefers digits over Hindi number words. */
export function extractAmountPaise(text) {
  const digit = text.match(/(\d+(?:\.\d{1,2})?)/);
  if (digit) return Math.round(Number(digit[1]) * 100);

  const tokens = tokenize(text);
  const runs = [];
  let run = [];
  for (const token of tokens) {
    if (NUMBER_WORDS[token] !== undefined || token === 'dedh' || token === 'dhai') {
      run.push(token);
    } else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);

  const values = runs.map(evalNumberRun).filter((value) => value > 0);
  if (!values.length) return null;
  return Math.round(Math.max(...values) * 100);
}

export function extractQuantity(text) {
  const digit = text.match(
    /(\d+)\s*(packet|packets|pack|packs|kg|kilo|kilos|litre|liter|litres|ltr|pcs|piece|pieces|dozen|bottle|bottles|pouch|pouches)?/,
  );
  if (digit) {
    return { quantity: Number(digit[1]), unit: digit[2] ?? null };
  }

  const word = text.match(
    /\b(ek|do|teen|char|chaar|panch|paanch|chhe|che|chah|saat|aath|nau|das|bees)\b\s*(packet|packets|pack|packs|kg|kilo|kilos|litre|liter|litres|ltr|pcs|piece|pieces|dozen|bottle|bottles|pouch|pouches)?/,
  );
  if (word) return { quantity: NUMBER_WORDS[word[1]], unit: word[2] ?? null };

  return { quantity: null, unit: null };
}

function resolveByName(text, items, { minLength = 3 } = {}) {
  const tokens = new Set(tokenize(text));
  const scored = items
    .map((item) => {
      const words = item.name
        .toLowerCase()
        .replace(/[()]/g, ' ')
        .split(/\s+/)
        .filter((word) => word.length >= minLength);
      const hits = words.filter((word) => tokens.has(word));
      return { item, score: hits.length ? Math.max(...hits.map((word) => word.length)) : 0 };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return { item: null, candidates: [] };
  const topScore = scored[0].score;
  const candidates = scored.filter((entry) => entry.score === topScore).map((entry) => entry.item);
  return { item: candidates.length === 1 ? candidates[0] : null, candidates };
}

function guessCustomerName(text) {
  const match = text.match(
    /([a-z\u0900-\u097F]+(?:\s+[a-z\u0900-\u097F]+)?)\s+(?:ji\s+)?(?:ne|ka|ki|ke|se)\b/,
  );
  if (!match) return null;
  const words = match[1].split(/\s+/).filter((word) => !STOP_NAME_WORDS.has(word));
  if (!words.length) return null;
  return words.map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
}

function categoryFor(text) {
  if (/(transport|tempo|petrol|diesel|auto|rickshaw|bhada)/.test(text)) return 'Transport';
  if (/(bijli|electricity|light bill)/.test(text)) return 'Bijli';
  if (/(kiraya|rent)/.test(text)) return 'Kiraya';
  if (/(salary|tankhwah|mazdoori)/.test(text)) return 'Salary';
  if (/(chai|nashta|khana|snack)/.test(text)) return 'Chai-nashta';
  if (/(supplier|maal|kharid)/.test(text)) return 'Supplier';
  return 'General';
}

function reminderTime(text) {
  const date = new Date();
  if (/\bkal\b/.test(text)) date.setDate(date.getDate() + 1);
  else if (/\bparso\b/.test(text)) date.setDate(date.getDate() + 2);

  const time = text.match(/(\d{1,2})(?::(\d{2}))?\s*(baje|am|pm|o.?clock)/);
  if (time) {
    let hour = Number(time[1]);
    const minutes = time[2] ? Number(time[2]) : 0;
    if (/\bpm\b/.test(text) && hour < 12) hour += 12;
    if (/\b(shaam|raat|dopahar)\b/.test(text) && hour < 12) hour += 12;
    if (/\b(subah|saver[ae])\b/.test(text) && hour === 12) hour = 0;
    date.setHours(hour, minutes, 0, 0);
  } else {
    date.setHours(9, 0, 0, 0);
  }
  return date.toISOString();
}

function reminderTitle(text) {
  const cleaned = text
    .replace(/\b(kal|aaj|parso|subah|shaam|raat|dopahar)\b/gi, ' ')
    .replace(/\b\d{1,2}(:\d{2})?\s*(baje|am|pm|o.?clock)?\b/gi, ' ')
    .replace(/\b(yaad|dilana|dilao|dila|remind|reminder|mujhe|me|kar|karo)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const title = cleaned || text.trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

const RULES = [
  { intent: 'help', test: /\b(help|madad|kya bol sakta|kya kar sakta|examples?)\b/ },
  {
    intent: 'balance_query',
    test: /(kitna|kitne|how much).{0,30}(baaki|baki|balance|due|paisa)/,
  },
  { intent: 'sales_query', test: /(total|kitni|kitna|how much).{0,20}(sale|sales|bikri)/ },
  { intent: 'reminder_create', test: /(yaad|remind)/ },
  {
    intent: 'stock_in',
    test: /(stock|godown|inventory|maal).{0,30}(add|daal|badha|jama|aaya|aaye)/,
  },
  { intent: 'stock_out', test: /(stock|godown|inventory).{0,30}(nikal|kam|khatam)/ },
  { intent: 'payment_received', test: /(de diye|de diya|de di|paid|payment|jama|wapis|wapas|mila)/ },
  { intent: 'credit_sale', test: /(udhaar|udhar|credit|khata)/ },
  {
    intent: 'expense',
    test: /(kharch|kharcha|expense|bijli|kiraya|transport|petrol|diesel|salary|tankhwah|nashta)/,
  },
  { intent: 'sale', test: /(sale|sales|bikri|becha|bech diya|bik gaya|bika|bech)/ },
];

/**
 * Deterministic Hinglish/English command parser. It never guesses between a
 * credit sale and a payment: ambiguous input is returned as such.
 */
export function parseIntent(rawText, { customers = [], products = [] } = {}) {
  const text = normalize(rawText);
  const amountPaise = extractAmountPaise(text);
  const { quantity, unit } = extractQuantity(text);
  const customerMatch = resolveByName(text, customers);
  const productMatch = resolveByName(text, products);

  let intent = 'unknown';
  for (const rule of RULES) {
    if (rule.test.test(text)) {
      intent = rule.intent;
      break;
    }
  }

  const guessedName = customerMatch.item ? null : guessCustomerName(text);

  if (intent === 'sale' && productMatch.item && quantity) {
    intent = 'stock_out';
  }

  if (
    intent === 'unknown' &&
    amountPaise &&
    (guessedName || customerMatch.item) &&
    !/(stock|sale|kharch|expense)/.test(text)
  ) {
    intent = 'ambiguous';
  }

  if (intent === 'unknown' && productMatch.item && quantity && /(add|daal|badha|aaya)/.test(text)) {
    intent = 'stock_in';
  }

  const parsed = {
    intent,
    label: INTENT_LABELS[intent],
    text: String(rawText ?? '').trim(),
    amountPaise: amountPaise ?? null,
    quantity: quantity ?? null,
    unit: unit ?? null,
    category: intent === 'expense' ? categoryFor(text) : null,
    dueAt: intent === 'reminder_create' ? reminderTime(text) : null,
    title: intent === 'reminder_create' ? reminderTitle(text) : null,
    range: intent === 'sales_query' ? (/(hafte|7 din|week)/.test(text) ? '7d' : /(mahina|30 din|month)/.test(text) ? '30d' : 'today') : null,
    customerId: customerMatch.item?.id ?? null,
    customerName: customerMatch.item?.name ?? guessedName ?? null,
    customerCandidates: customerMatch.candidates ?? [],
    productId: productMatch.item?.id ?? null,
    productName: productMatch.item?.name ?? null,
    productCandidates: productMatch.candidates ?? [],
    missing: [],
  };

  const missing = [];
  if (intent === 'credit_sale' || intent === 'payment_received') {
    if (!parsed.customerId) missing.push('customer');
    if (!parsed.amountPaise) missing.push('amount');
  }
  if (intent === 'sale' || intent === 'expense') {
    if (!parsed.amountPaise) missing.push('amount');
  }
  if (intent === 'stock_in' || intent === 'stock_out') {
    if (!parsed.productId) missing.push('product');
    if (!parsed.quantity) missing.push('quantity');
  }
  if (intent === 'balance_query' && !parsed.customerId) missing.push('customer');
  parsed.missing = missing;

  return parsed;
}
