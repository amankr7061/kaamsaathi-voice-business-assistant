import { GoogleGenAI } from '@google/genai';
import { config, isAiConfigured } from '../config/env.js';
import {
  detectLanguage,
  isSupportedLanguage,
  LANGUAGE_MAP,
  OFFLINE_PHRASEBOOK,
} from '../config/languages.js';
import { badRequest } from '../utils/http.js';

let cachedClient = null;

function getGeminiClient() {
  if (!isAiConfigured()) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return cachedClient;
}

/**
 * Deterministic fallback business-command parser on the backend.
 * Works completely without GEMINI_API_KEY.
 */
export function deterministicInterpret(text, { customers = [], products = [] } = {}) {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  const detectedLanguage = detectLanguage(raw);

  // Extract first positive numeric value (supports comma formatting like 1,200)
  const amountMatches = [...lower.matchAll(/(\d[\d,]*(?:\.\d{1,2})?)/g)];
  const numbers = amountMatches.map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => Number.isFinite(n) && n > 0);

  const matchedCustomers = customers.filter((c) => {
    const tokens = c.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    return tokens.some((token) => lower.includes(token));
  });

  const matchedProducts = products.filter((p) => {
    const tokens = p.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    return tokens.some((token) => lower.includes(token));
  });

  let intent = 'unknown';
  let confidence = 0.4;

  if (/(udhaar|udhar|credit|baki|बाकी|उधार|उधारी)/i.test(lower)) {
    intent = /(diya|diye|paid|jama|payment|जमा|दिए|दिया|भरे)/i.test(lower) ? 'payment_received' : 'credit_sale';
    confidence = 0.85;
  } else if (/(balance|hisab|hisaab|kitna baki|कितना बाकी|बैलेंस|बाकी कितना)/i.test(lower)) {
    intent = 'balance_query';
    confidence = 0.86;
  } else if (/(total sale|aaj ki sale|kitni sale|बिक्री|सेल कितना)/i.test(lower)) {
    intent = 'sales_query';
    confidence = 0.86;
  } else if (/(kharcha|expense|bhada|bill|rent|खर्च|खर्चा|भाड़ा)/i.test(lower)) {
    intent = 'expense';
    confidence = 0.84;
  } else if (/(stock.*add|add.*stock|khareeda|kharida|stock in|restock|स्टॉक.*जोड़|आया)/i.test(lower) || (/(add karo|jodo|जोड़ो|बढ़ाओ)/i.test(lower) && matchedProducts.length > 0)) {
    intent = 'stock_in';
    confidence = 0.82;
  } else if (/(bech|becha|bechi|sold|stock out|बेच|बेचा|विक्री)/i.test(lower)) {
    intent = matchedProducts.length > 0 ? 'stock_out' : 'sale';
    confidence = 0.8;
  } else if (/(yaad|remind|reminder|kal.*baje|याद दिलाना|रिमाइंडर)/i.test(lower)) {
    intent = 'reminder_create';
    confidence = 0.8;
  } else if (/(diya|diye|paid|received|jama|दिए|दिया|मिले)/i.test(lower) && matchedCustomers.length > 0) {
    intent = 'payment_received';
    confidence = 0.78;
  } else if (/(sale|bikri|बिक्री|सेल)/i.test(lower)) {
    intent = 'sale';
    confidence = 0.78;
  }

  let unit = null;
  if (/\b(kg|kilo|किलो)\b/i.test(lower)) unit = 'kg';
  else if (/\b(g|gm|gram|ग्राम)\b/i.test(lower)) unit = 'g';
  else if (/\b(litre|liter|ltr|लीटर)\b/i.test(lower)) unit = 'litre';
  else if (/\b(ml|एमएल)\b/i.test(lower)) unit = 'ml';
  else if (/\b(packet|pkt|पैकेट)\b/i.test(lower)) unit = 'packet';
  else if (/\b(pcs|piece|पीस)\b/i.test(lower)) unit = 'pcs';

  const isMoneyIntent = ['credit_sale', 'payment_received', 'sale', 'expense'].includes(intent);
  const isStockIntent = ['stock_in', 'stock_out'].includes(intent);

  const amountRupees = isMoneyIntent && numbers.length > 0 ? numbers[0] : null;
  const quantity = isStockIntent && numbers.length > 0 ? numbers[0] : null;

  return {
    intent,
    confidence,
    detectedLanguage,
    fields: {
      customerMatches: matchedCustomers.map((c) => ({ id: c.id, name: c.name, balancePaise: c.balancePaise })),
      customerId: matchedCustomers.length === 1 ? matchedCustomers[0].id : null,
      productMatches: matchedProducts.map((p) => ({ id: p.id, name: p.name, unit: p.unit })),
      productId: matchedProducts.length === 1 ? matchedProducts[0].id : null,
      amountRupees,
      quantity,
      unit: unit || (matchedProducts.length === 1 ? matchedProducts[0].unit : null),
      category: intent === 'expense' ? (/transport|bhada|auto/i.test(lower) ? 'Transport' : 'General') : 'Counter Sales',
      title: intent === 'reminder_create' ? raw : '',
    },
    source: 'deterministic',
    aiConfigured: isAiConfigured(),
  };
}

/**
 * Optional Gemini enhancement for business command interpretation.
 * Never executes DB writes; returns structured preview data only.
 */
export async function interpretBusinessCommand({ text, customers = [], products = [] }) {
  const clean = String(text || '').trim();
  if (!clean) {
    throw badRequest('Command text is required.', { text: 'required' });
  }

  const fallback = deterministicInterpret(clean, { customers, products });
  const client = getGeminiClient();
  if (!client) {
    return {
      ...fallback,
      notice: 'AI service is not configured. Using built-in offline parser.',
    };
  }

  try {
    const prompt = [
      'You parse Indian shopkeeper voice commands into strict JSON.',
      'Allowed intents: credit_sale, payment_received, sale, expense, balance_query, sales_query, stock_in, stock_out, reminder_create, unknown.',
      `Known customers: ${customers.map((c) => `${c.id}:${c.name}`).join(', ') || 'none'}`,
      `Known products: ${products.map((p) => `${p.id}:${p.name}(${p.unit})`).join(', ') || 'none'}`,
      'Never invent customerId or productId if ambiguous or unknown; return null.',
      `Input text: ${JSON.stringify(clean)}`,
      'Return JSON with keys: intent, amountRupees, quantity, unit, customerId, productId, category, title.',
    ].join('\n');

    const response = await client.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const parsed = JSON.parse(response.text || '{}');
    return {
      ...fallback,
      intent: parsed.intent || fallback.intent,
      fields: {
        ...fallback.fields,
        amountRupees: typeof parsed.amountRupees === 'number' && parsed.amountRupees > 0 ? parsed.amountRupees : fallback.fields.amountRupees,
        quantity: typeof parsed.quantity === 'number' && parsed.quantity > 0 ? parsed.quantity : fallback.fields.quantity,
        unit: parsed.unit || fallback.fields.unit,
        customerId: Number.isInteger(parsed.customerId) ? parsed.customerId : fallback.fields.customerId,
        productId: Number.isInteger(parsed.productId) ? parsed.productId : fallback.fields.productId,
        category: parsed.category || fallback.fields.category,
        title: parsed.title || fallback.fields.title,
      },
      source: 'gemini',
      aiConfigured: true,
    };
  } catch {
    return {
      ...fallback,
      notice: 'AI interpretation was unavailable; fell back to built-in parser.',
    };
  }
}

/**
 * Isolated text translation workflow.
 * Never triggers or modifies any financial/stock record.
 * Does not store raw audio or transcripts.
 */
export async function translateText({ text, sourceLanguage = 'auto', targetLanguage = 'hi' }) {
  const clean = String(text || '').trim();
  if (!clean) {
    throw badRequest('Text to translate is required.', { text: 'required' });
  }
  if (!isSupportedLanguage(targetLanguage)) {
    throw badRequest('Target language must be one of the 7 supported languages.', { targetLanguage: 'invalid' });
  }

  const detected =
    sourceLanguage === 'auto' || !isSupportedLanguage(sourceLanguage)
      ? detectLanguage(clean, targetLanguage)
      : { code: sourceLanguage, confidence: 1, method: 'manual', needsManualSelection: false, candidates: [sourceLanguage] };

  const sourceCode = detected.code;
  const targetLang = LANGUAGE_MAP.get(targetLanguage);
  const sourceLang = LANGUAGE_MAP.get(sourceCode);

  if (sourceCode === targetLanguage && !detected.needsManualSelection) {
    return {
      originalText: clean,
      translatedText: clean,
      detectedSource: detected,
      sourceLanguage: sourceCode,
      targetLanguage,
      provider: 'passthrough',
      aiConfigured: isAiConfigured(),
      notice: `Input is already in ${targetLang.name}.`,
    };
  }

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = [
        `Translate the following Indian shop/customer sentence from ${sourceLang?.name || sourceCode} to ${targetLang.name} (${targetLang.nativeName}).`,
        'Return ONLY the natural translated text, nothing else.',
        `Sentence: ${JSON.stringify(clean)}`,
      ].join('\n');

      const response = await client.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });

      const translated = String(response.text || '').trim();
      if (translated) {
        return {
          originalText: clean,
          translatedText: translated,
          detectedSource: detected,
          sourceLanguage: sourceCode,
          targetLanguage,
          provider: 'gemini',
          aiConfigured: true,
          notice: null,
        };
      }
    } catch {
      // Fall through to honest offline fallback below.
    }
  }

  // Offline phrasebook match when GEMINI_API_KEY is missing or Gemini call fails.
  const lower = clean.toLowerCase();
  const matchedEntry = OFFLINE_PHRASEBOOK.find((entry) =>
    entry.matches.some((kw) => lower.includes(kw.toLowerCase())),
  );

  if (matchedEntry && matchedEntry.translations[targetLanguage]) {
    return {
      originalText: clean,
      translatedText: matchedEntry.translations[targetLanguage],
      detectedSource: detected,
      sourceLanguage: sourceCode,
      targetLanguage,
      provider: 'offline_phrasebook',
      aiConfigured: isAiConfigured(),
      notice: isAiConfigured()
        ? 'Live AI translation failed; used offline shop phrasebook.'
        : 'AI service is not configured — used built-in shop phrasebook. Configure GEMINI_API_KEY on the backend for full free-form translation.',
    };
  }

  return {
    originalText: clean,
    translatedText: clean,
    detectedSource: detected,
    sourceLanguage: sourceCode,
    targetLanguage,
    provider: 'unavailable',
    aiConfigured: isAiConfigured(),
    notice: isAiConfigured()
      ? 'Translation provider could not translate this sentence right now. You can edit the text manually.'
      : 'AI service is not configured. Configure GEMINI_API_KEY on the backend for free-form translation across all 7 languages; you can still edit or copy the text below.',
  };
}
