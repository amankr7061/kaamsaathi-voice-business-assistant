import {
  calculateUnitPrice,
  detectLanguage,
  LANGUAGE_MAP,
  normalizeUnit,
  OFFLINE_PHRASEBOOK,
} from './helpers.js';

const WORD_NUMBERS = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  das: 10, aadha: 0.5, half: 0.5, dedh: 1.5, dhai: 2.5,
};

const PRODUCT_SYNONYMS = {
  sugar: ['cheeni', 'chini', 'sugar', 'sakhar', 'चीनी', 'साखर'],
  rice: ['chawal', 'rice', 'basmati', 'tandul', 'चावल', 'तांदूळ'],
  milk: ['doodh', 'milk', 'दूध'],
  oil: ['tel', 'oil', 'mustard', 'तेल'],
  dal: ['dal', 'daal', 'toor', 'दाल'],
  bread: ['bread', 'ब्रेड'],
};

function fmtRs(paise) {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function parseCalcVoice(text) {
  let norm = String(text || '').toLowerCase();
  for (const [w, n] of Object.entries(WORD_NUMBERS)) {
    norm = norm.replace(new RegExp(`(^|\\s)${w}(?=\\s+(?:kilo|kg|gram|g|gm|litre|liter|ml))`, 'gi'), `$1${n}`);
  }
  const units = [...norm.matchAll(/(\d+(?:\.\d+)?)\s*(kg|kilo|g|gm|gram|grams|litre|liter|ltr|ml|किलो|ग्राम|लीटर)\b/gi)]
    .map((m) => ({ qty: Number(m[1]), unit: normalizeUnit(m[2]), index: m.index ?? 0 }));
  const monies = [...norm.matchAll(/(?:₹\s*(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupaye|rupee|rs\.?|रुपये))/gi)]
    .map((m) => ({ amount: Number((m[1] || m[2]).replace(/,/g, '')), index: m.index ?? 0 }));

  if (units.length >= 2 && monies.length >= 1) {
    const rIdx = monies[0].index;
    const base = Math.abs(units[1].index - rIdx) < Math.abs(units[0].index - rIdx) ? units[1] : units[0];
    const target = base === units[0] ? units[1] : units[0];
    return calculateUnitPrice({
      quantity: target.qty,
      quantityUnit: target.unit,
      ratePaise: Math.round((monies[0].amount * 100) / base.qty),
      rateUnit: base.unit,
    });
  }
  return null;
}

export async function runGeminiJson(env, prompt) {
  const key = (env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'your_api_key_here') return null;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch {
    return null;
  }
}

export async function translateWithD1Env(env, { text, sourceLanguage = 'auto', targetLanguage = 'hi' }) {
  const clean = String(text || '').trim();
  const detected = sourceLanguage === 'auto' || !LANGUAGE_MAP.has(sourceLanguage)
    ? detectLanguage(clean, targetLanguage)
    : { code: sourceLanguage, confidence: 1, method: 'manual', needsManualSelection: false };
  const targetLang = LANGUAGE_MAP.get(targetLanguage);
  const sourceLang = LANGUAGE_MAP.get(detected.code);
  const aiConfigured = Boolean((env.GEMINI_API_KEY || '').trim() && env.GEMINI_API_KEY !== 'your_api_key_here');

  if (detected.code === targetLanguage && !detected.needsManualSelection) {
    return {
      originalText: clean,
      translatedText: clean,
      detectedSource: detected,
      sourceLanguage: detected.code,
      targetLanguage,
      provider: 'passthrough',
      aiConfigured,
      notice: `Input is already in ${targetLang.name}.`,
    };
  }

  if (aiConfigured) {
    const aiText = await runGeminiJson(
      env,
      `Translate from ${sourceLang?.name || detected.code} to ${targetLang.name}. Return ONLY translated text:\n${clean}`,
    );
    if (aiText?.trim()) {
      return {
        originalText: clean,
        translatedText: aiText.trim(),
        detectedSource: detected,
        sourceLanguage: detected.code,
        targetLanguage,
        provider: 'gemini',
        aiConfigured: true,
        notice: null,
      };
    }
  }

  const lower = clean.toLowerCase();
  const entry = OFFLINE_PHRASEBOOK.find((e) => e.matches.some((m) => lower.includes(m)));
  if (entry && entry.translations[targetLanguage]) {
    return {
      originalText: clean,
      translatedText: entry.translations[targetLanguage],
      detectedSource: detected,
      sourceLanguage: detected.code,
      targetLanguage,
      provider: 'offline_phrasebook',
      aiConfigured,
      notice: aiConfigured
        ? 'Live AI translation unavailable; used offline phrasebook.'
        : 'AI service is not configured — used built-in shop phrasebook.',
    };
  }

  return {
    originalText: clean,
    translatedText: clean,
    detectedSource: detected,
    sourceLanguage: detected.code,
    targetLanguage,
    provider: 'unavailable',
    aiConfigured,
    notice: 'AI service is not configured. Configure GEMINI_API_KEY in Cloudflare Pages settings for free-form translation.',
  };
}

export async function processD1AgentMessage({ db, env, shopId, text, responseLanguage = 'auto', context = {} }) {
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();
  const detectedLanguage = detectLanguage(clean);
  const replyLanguage = responseLanguage !== 'auto' && LANGUAGE_MAP.has(responseLanguage) ? responseLanguage : detectedLanguage.code;
  const aiConfigured = Boolean((env.GEMINI_API_KEY || '').trim() && env.GEMINI_API_KEY !== 'your_api_key_here');

  const nextContext = {
    activeCustomerId: context.activeCustomerId || null,
    activeCustomerName: context.activeCustomerName || null,
    pendingAction: context.pendingAction || null,
  };

  if (nextContext.pendingAction) {
    if (/^(haan|han|ha|yes|confirm|ok|okay|theek hai|kar do|save|जी|हाँ)$/i.test(clean)) {
      return {
        intent: 'confirm_pending',
        actionType: 'confirm_pending',
        detectedLanguage,
        replyLanguage,
        replyText: 'Confirmed — saving transaction now.',
        pendingAction: nextContext.pendingAction,
        context: nextContext,
        aiConfigured,
      };
    }
    if (/^(nahi|nahin|no|cancel|mat karo)$/i.test(clean)) {
      return {
        intent: 'cancel_pending',
        actionType: 'cancel_pending',
        detectedLanguage,
        replyLanguage,
        replyText: 'Cancelled. Nothing was saved.',
        context: { ...nextContext, pendingAction: null },
        aiConfigured,
      };
    }
  }

  if (/(kitne ka|kitna hoga|rate kitna|calculate|gram|kg|kilo|litre|ml)/i.test(lower) &&
      /(agar|toh|if|for|kitne ka|kitna hoga|rate kitna)/i.test(lower) &&
      !/(udhaar|udhar|jama|de diye|diya|liya|bech|khata)/i.test(lower)) {
    const calc = parseCalcVoice(clean);
    if (calc?.ok) {
      return {
        intent: 'calculator',
        actionType: 'read',
        detectedLanguage,
        replyLanguage,
        replyText: `Hisab: ${calc.formula}`,
        calculation: calc,
        context: { ...nextContext, pendingAction: null },
        aiConfigured,
      };
    }
  }

  const custRes = await db.prepare(
    `SELECT c.id, c.name, c.phone, c.locality, c.notes,
            COALESCE(SUM(CASE WHEN t.status = 'posted' AND l.direction = 'credit' THEN l.amount_paise ELSE 0 END), 0)
            - COALESCE(SUM(CASE WHEN t.status = 'posted' AND l.direction = 'payment' THEN l.amount_paise ELSE 0 END), 0) AS balancePaise
     FROM customers c
     LEFT JOIN ledger_entries l ON l.customer_id = c.id
     LEFT JOIN transactions t ON t.id = l.transaction_id AND t.shop_id = c.shop_id
     WHERE c.shop_id = ? AND c.archived_at IS NULL
     GROUP BY c.id`,
  ).bind(shopId).all();
  const customers = custRes.results || [];

  const prodRes = await db.prepare(
    `SELECT id, name, unit, selling_price_paise AS sellingPricePaise, stock_qty AS stockQty, low_stock_threshold AS lowStockThreshold
     FROM products WHERE shop_id = ? AND active = 1`,
  ).bind(shopId).all();
  const products = prodRes.results || [];

  let customerMatches = customers.filter((c) => lower.includes(c.name.toLowerCase()));
  if (customerMatches.length === 0) {
    customerMatches = customers.filter((c) =>
      c.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 3).some((tok) => new RegExp(`(^|[^a-z0-9])${tok}([^a-z0-9]|$)`, 'i').test(lower)),
    );
  }
  if (customerMatches.length === 0 && /\b(usne|uska|uski|uske|unhone|he|she|his|her)\b/i.test(lower) && nextContext.activeCustomerId) {
    const ctxC = customers.find((c) => c.id === Number(nextContext.activeCustomerId));
    if (ctxC) customerMatches = [ctxC];
  }

  if (customerMatches.length > 1) {
    return {
      intent: 'clarify_customer',
      actionType: 'clarify',
      detectedLanguage,
      replyLanguage,
      replyText: `Found ${customerMatches.length} matching customers. Please select one:`,
      matches: customerMatches,
      originalText: clean,
      context: nextContext,
      aiConfigured,
    };
  }

  const cust = customerMatches.length === 1 ? customerMatches[0] : null;
  if (cust) {
    nextContext.activeCustomerId = cust.id;
    nextContext.activeCustomerName = cust.name;
  }

  let matchedProduct = products.find((p) =>
    p.name.toLowerCase().replace(/[()]/g, ' ').split(/\s+/).filter((t) => t.length >= 3).some((tok) => lower.includes(tok)),
  ) || null;
  if (!matchedProduct) {
    for (const syns of Object.values(PRODUCT_SYNONYMS)) {
      if (syns.some((s) => lower.includes(s))) {
        matchedProduct = products.find((p) => syns.some((s) => p.name.toLowerCase().includes(s))) || null;
        if (matchedProduct) break;
      }
    }
  }

  if (/(khata kholo|open khata|open account)/i.test(lower)) {
    return {
      intent: 'open_khata',
      actionType: 'navigate',
      navigateTo: 'khata',
      detectedLanguage,
      replyLanguage,
      replyText: cust ? `${cust.name} ka khata khol rahe hain. Baaki udhaar: ${fmtRs(cust.balancePaise)}.` : 'Udhaar Khata khol rahe hain.',
      context: nextContext,
      aiConfigured,
    };
  }

  if (/(kitna udhaar|balance|baaki hai|baki hai|hisab|hisaab)/i.test(lower) && cust) {
    return {
      intent: 'balance_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: `${cust.name} ke account mein ${fmtRs(cust.balancePaise)} ka pending udhaar hai.`,
      context: nextContext,
      aiConfigured,
    };
  }

  if (/(pending balance|pending balances|kis kis ka|udhaar list)/i.test(lower)) {
    const pending = customers.filter((c) => c.balancePaise > 0).sort((a, b) => b.balancePaise - a.balancePaise);
    const total = pending.reduce((s, p) => s + p.balancePaise, 0);
    return {
      intent: 'pending_balances_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: pending.length > 0 ? `Kul ${pending.length} customers par ${fmtRs(total)} udhaar baaki hai.` : 'Kisi par udhaar baaki nahi hai.',
      reportData: { pending, totalDuePaise: total },
      context: nextContext,
      aiConfigured,
    };
  }

  if (/(product[- ]wise|product sales|kaun sa samaan)/i.test(lower)) {
    const pSales = await db.prepare(
      `SELECT p.id AS productId, p.name AS productName, p.unit,
              COALESCE(SUM(ti.quantity), 0) AS totalQuantity,
              COALESCE(SUM(ti.quantity * ti.unit_price_paise), 0) AS totalRevenuePaise
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       JOIN products p ON p.id = ti.product_id
       WHERE t.shop_id = ? AND t.status = 'posted' AND t.type IN ('sale', 'credit')
       GROUP BY p.id ORDER BY totalRevenuePaise DESC`,
    ).bind(shopId).all();
    const list = pSales.results || [];
    return {
      intent: 'product_sales_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: list.length > 0
        ? `Product sales: ${list.slice(0, 4).map((p) => `${p.productName} (${fmtRs(p.totalRevenuePaise)})`).join(', ')}.`
        : 'Abhi itemized sales record nahi hain.',
      reportData: { products: list },
      context: nextContext,
      aiConfigured,
    };
  }

  if (/(total sale|aaj ki sale|today'?s sale|kitni sale)/i.test(lower)) {
    const row = await db.prepare(
      `SELECT COALESCE(SUM(CASE WHEN type IN ('sale','credit') THEN amount_paise ELSE 0 END), 0) AS sales,
              COALESCE(SUM(CASE WHEN type IN ('sale','payment') THEN amount_paise ELSE 0 END), 0) AS cash
       FROM transactions WHERE shop_id = ? AND status = 'posted'
         AND date(occurred_at, '+330 minutes') = date('now', '+330 minutes')`,
    ).bind(shopId).first();
    return {
      intent: 'sales_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: `Aaj ki kul sale ${fmtRs(row?.sales || 0)} hai. Cash collected: ${fmtRs(row?.cash || 0)}.`,
      context: nextContext,
      aiConfigured,
    };
  }

  if (/(check.*stock|available stock|stock dikhao)/i.test(lower)) {
    return {
      intent: 'stock_check',
      actionType: 'navigate',
      navigateTo: 'stock',
      detectedLanguage,
      replyLanguage,
      replyText: `Kul ${products.length} items inventory mein hain.`,
      context: nextContext,
      aiConfigured,
    };
  }

  const qtyMatch = lower.match(/(\d+(?:\.\d+)?)\s*(kg|kilo|g|gm|gram|litre|liter|ml|packet|pcs|किलो|ग्राम|लीटर)\b/i);
  const rateMatch = lower.match(/(?:rate|bhav|daam|price)\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  const paidMatch = lower.match(/(?:aur|and|,)?\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupaye|rupees|rs\.?|₹)?\s*(?:jama|de diye|diya|diye|paid|deposit)/i);
  const allNums = [...lower.matchAll(/(\d[\d,]*(?:\.\d{1,2})?)/g)].map((m) => Number(m[1].replace(/,/g, '')));
  const spokenNameMatch = clean.match(/^([A-Za-z\u0900-\u097F]{2,25})\s+(?:ne|ke|ka|ki|ko)\b/i);
  const spokenName = !cust && spokenNameMatch && !['aaj', 'kal', 'ek', 'usne'].includes(spokenNameMatch[1].toLowerCase()) ? spokenNameMatch[1] : '';

  const hasPay = /(jama|chuka|de diye|diya|diye|paid|payment)/i.test(lower);
  const hasCredit = /(udhaar|udhar|credit)/i.test(lower);
  const hasBuy = /(liya|liye|li hai|khareeda|becha|sold)/i.test(lower);
  const hasStockIn = /(stock.*add|add.*stock|restock)/i.test(lower) || (/(add karo)/i.test(lower) && matchedProduct);
  const hasExp = /(kharcha|expense|bhada|bill|rent)/i.test(lower);

  if ((matchedProduct || qtyMatch) && (hasBuy || (hasPay && qtyMatch)) && !hasStockIn) {
    const qty = qtyMatch ? Number(qtyMatch[1]) : 1;
    const unit = qtyMatch ? normalizeUnit(qtyMatch[2]) : matchedProduct?.unit || 'kg';
    const rateRs = rateMatch ? Number(rateMatch[1].replace(/,/g, '')) : (matchedProduct?.sellingPricePaise ? matchedProduct.sellingPricePaise / 100 : '');
    const totalRs = rateRs !== '' ? Math.round(qty * Number(rateRs) * 100) / 100 : '';
    const paidRs = paidMatch ? Number(paidMatch[1].replace(/,/g, '')) : 0;
    const draft = {
      intent: 'compound_sale',
      customerId: cust ? String(cust.id) : '',
      spokenCustomerName: spokenName,
      items: [{ productId: matchedProduct ? String(matchedProduct.id) : '', productName: matchedProduct?.name || '', quantity: String(qty), unit, rateRupees: rateRs !== '' ? String(rateRs) : '' }],
      totalRupees: totalRs !== '' ? String(totalRs) : '',
      paidRupees: String(paidRs),
      note: clean,
    };
    return {
      intent: 'compound_sale',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${cust?.name || spokenName || 'Customer'} ki purchase entry form tayyar hai.${totalRs !== '' ? ` Kul: ₹${totalRs}, Jama: ₹${paidRs}, Baaki: ₹${Math.max(0, totalRs - paidRs)}.` : ''} Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured,
    };
  }

  if (hasPay && !hasExp) {
    const amt = paidMatch ? Number(paidMatch[1].replace(/,/g, '')) : (allNums[0] || '');
    const draft = { intent: 'payment_received', customerId: cust ? String(cust.id) : '', spokenCustomerName: spokenName, amountRupees: amt ? String(amt) : '', note: clean, allowOverpayment: false };
    return {
      intent: 'payment_received',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${cust?.name || spokenName || 'Customer'} ka ₹${amt || '?'} payment entry ready hai. Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured,
    };
  }

  if (hasCredit) {
    const amt = allNums[0] || '';
    const draft = { intent: 'credit_sale', customerId: cust ? String(cust.id) : '', spokenCustomerName: spokenName, amountRupees: amt ? String(amt) : '', note: clean };
    return {
      intent: 'credit_sale',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${cust?.name || spokenName || 'Customer'} ke liye ₹${amt || '?'} udhaar entry ready hai. Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured,
    };
  }

  if (hasExp) {
    const amt = allNums[0] || '';
    const draft = { intent: 'expense', amountRupees: amt ? String(amt) : '', category: /transport|bhada/i.test(lower) ? 'Transport' : 'General', note: clean };
    return {
      intent: 'expense',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `₹${amt || '?'} kharcha entry tayyar hai. Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured,
    };
  }

  if (hasStockIn) {
    const qty = qtyMatch ? Number(qtyMatch[1]) : (allNums[0] || '');
    const draft = { intent: 'stock_in', productId: matchedProduct ? String(matchedProduct.id) : '', quantity: qty ? String(qty) : '', unit: matchedProduct?.unit || 'pcs', note: clean };
    return {
      intent: 'stock_in',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${matchedProduct?.name || 'Product'} mein ${qty || '?'} stock add entry ready hai. Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured,
    };
  }

  const draft = { intent: 'sale', amountRupees: allNums[0] ? String(allNums[0]) : '', category: 'Counter Sales', note: clean };
  return {
    intent: 'unknown',
    actionType: 'clarify',
    detectedLanguage,
    replyLanguage,
    replyText: 'Command samajhne mein madad karein — niche form edit karein ya udhaar/payment/stock/hisab poochein.',
    formDraft: draft,
    context: nextContext,
    aiConfigured,
  };
}
