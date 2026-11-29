import { GoogleGenAI } from '@google/genai';
import { config, isAiConfigured } from '../config/env.js';
import { detectLanguage, isSupportedLanguage } from '../config/languages.js';
import { parseCalculatorVoiceQuery } from '../utils/calculator.js';
import { badRequest } from '../utils/http.js';
import { listCustomers, getCustomerLedger } from './customersService.js';
import { getDashboard } from './dashboardService.js';
import {
  getCustomerPaymentsInDays,
  getDailyPaymentsReceived,
  getPendingBalancesSummary,
  getProductWiseSales,
} from './reportsService.js';
import { listProducts } from './stockService.js';
import { listTransactions } from './transactionsService.js';

let cachedClient = null;
function getGeminiClient() {
  if (!isAiConfigured()) return null;
  if (!cachedClient) cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  return cachedClient;
}

const PRODUCT_SYNONYMS = {
  sugar: ['cheeni', 'chini', 'sugar', 'sakhar', 'चीनी', 'साखर', 'চিনি'],
  rice: ['chawal', 'rice', 'basmati', 'tandul', 'चावल', 'तांदूळ', 'চাল', 'బియ్యం', 'அரிசி'],
  milk: ['doodh', 'milk', 'दूध', 'দুধ'],
  oil: ['tel', 'oil', 'mustard', 'तेल'],
  dal: ['dal', 'daal', 'toor', 'दाल'],
  bread: ['bread', 'ब्रेड'],
  flour: ['atta', 'aata', 'flour', 'आटा'],
};

function formatRupees(paise) {
  const num = Number(paise || 0) / 100;
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function findCustomerMatches(text, customers) {
  const lower = text.toLowerCase();
  const exactFull = customers.filter((c) => lower.includes(c.name.toLowerCase()));
  if (exactFull.length > 0) return exactFull;

  return customers.filter((c) => {
    const tokens = c.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    return tokens.some((tok) => {
      const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(lower);
    });
  });
}

function findProductMatches(text, products) {
  const lower = text.toLowerCase();
  const direct = products.filter((p) => {
    const tokens = p.name
      .toLowerCase()
      .replace(/[()]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    return tokens.some((tok) => lower.includes(tok));
  });
  if (direct.length > 0) return direct;

  // Match via multilingual synonyms
  for (const synonyms of Object.values(PRODUCT_SYNONYMS)) {
    if (synonyms.some((syn) => lower.includes(syn))) {
      const matched = products.filter((p) => {
        const pname = p.name.toLowerCase();
        return synonyms.some((syn) => pname.includes(syn));
      });
      if (matched.length > 0) return matched;
    }
  }
  return [];
}

/**
 * Extract spoken name candidate when customer isn't in DB yet (e.g. "Mohan ne 6000...").
 */
function extractSpokenCustomerCandidate(text) {
  const m =
    text.match(/^([A-Za-z\u0900-\u097F]{2,25})\s+(?:ne|ke|ka|ki|ko|ने|के|का|की|को)\b/i) ||
    text.match(/\b([A-Za-z]{2,25})\s+(?:ne|ke|ka|ki|ko)\b/i);
  if (!m) return null;
  const candidate = m[1].trim();
  const stopWords = new Set(['aaj', 'kal', 'usne', 'unka', 'uska', 'ek', 'do', 'total', 'show', 'check', 'add', 'pichhle', 'maine']);
  if (stopWords.has(candidate.toLowerCase())) return null;
  return candidate.charAt(0).toUpperCase() + candidate.slice(1);
}

function localizeText(langCode, templates) {
  return templates[langCode] || templates.hi || templates.en;
}

function extractPurchaseAndPaymentParts(text, matchedProduct) {
  const lower = text.toLowerCase();

  // Extract explicit quantity + unit (e.g., "100 kilo", "5 kilo", "250 gram")
  const qtyMatch = lower.match(
    /(\d+(?:\.\d+)?)\s*(kg|kilo|kilogram|g|gm|gram|litre|liter|ltr|ml|packet|pkt|pcs|piece|किलो|ग्राम|लीटर|पैकेट|पीस)\b/i,
  );
  let quantity = qtyMatch ? Number(qtyMatch[1]) : null;
  let unit = qtyMatch ? qtyMatch[2].toLowerCase() : matchedProduct?.unit || 'pcs';
  if (['kilo', 'kilogram', 'किलो'].includes(unit)) unit = 'kg';
  else if (['gm', 'gram', 'ग्राम'].includes(unit)) unit = 'g';
  else if (['liter', 'ltr', 'लीटर'].includes(unit)) unit = 'litre';
  else if (['pkt', 'पैकेट'].includes(unit)) unit = 'packet';
  else if (['piece', 'पीस'].includes(unit)) unit = 'pcs';

  // Extract explicit spoken rate (e.g., "rate 50 rupaye kilo" or "50 rupaye kilo")
  let rateRupees = null;
  const rateMatch =
    lower.match(/(?:rate|bhav|daam|price)\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i) ||
    lower.match(/(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupaye|rs\.?|₹)?\s*(?:per|\/)?\s*(?:kilo|kg|litre|packet|pcs)\b/i);
  if (rateMatch) {
    rateRupees = Number(rateMatch[1].replace(/,/g, ''));
  } else if (matchedProduct?.sellingPricePaise > 0) {
    rateRupees = matchedProduct.sellingPricePaise / 100;
  }

  // Extract payment amount mentioned alongside purchase (e.g., "aur 100 rupaye jama kiye" / "aur 100 rupaye de diye")
  let paidRupees = 0;
  const paidClause = lower.match(
    /(?:aur|and|,)?\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupaye|rupees|rs\.?|₹)?\s*(?:jama|de diye|diya|diye|paid|pay|deposit)/i,
  );
  if (paidClause) {
    paidRupees = Number(paidClause[1].replace(/,/g, ''));
  }

  // Extract standalone amount if no product/rate
  const allNums = [...lower.matchAll(/(\d[\d,]*(?:\.\d{1,2})?)/g)]
    .map((m) => Number(m[1].replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0);

  return {
    quantity,
    unit,
    rateRupees,
    paidRupees,
    firstNumber: allNums[0] ?? null,
  };
}

/**
 * Process a conversational voice/text turn for KaamSaathi Shop Management Agent.
 * Always performs deterministic DB lookups & math; never commits DB writes directly without confirmation.
 */
export async function processAgentMessage(
  shopId,
  { text, responseLanguage = 'auto', context = {} },
) {
  const clean = String(text || '').trim();
  if (!clean) {
    throw badRequest('Speak or type a message for the assistant.', { text: 'required' });
  }

  const lower = clean.toLowerCase();
  const detectedLanguage = detectLanguage(clean);
  const replyLanguage =
    responseLanguage !== 'auto' && isSupportedLanguage(responseLanguage)
      ? responseLanguage
      : detectedLanguage.code;

  const customers = listCustomers(shopId);
  const products = listProducts(shopId);

  const nextContext = {
    activeCustomerId: context.activeCustomerId || null,
    activeCustomerName: context.activeCustomerName || null,
    pendingAction: context.pendingAction || null,
  };

  // 1. Handle confirmation / cancellation of an existing pending draft
  if (nextContext.pendingAction) {
    if (/^(haan|han|ha|yes|confirm|ok|okay|theek hai|thik hai|kar do|save|जी|हाँ|हो)$/i.test(clean)) {
      return {
        intent: 'confirm_pending',
        actionType: 'confirm_pending',
        detectedLanguage,
        replyLanguage,
        replyText: localizeText(replyLanguage, {
          hi: 'Confirmed — transaction save ho raha hai.',
          en: 'Confirmed — saving your transaction now.',
          mr: 'निश्चित झाले — व्यवहार जतन करत आहे.',
          bn: 'নিশ্চিত হয়েছে — লেনদেন সংরক্ষণ করা হচ্ছে।',
        }),
        pendingAction: nextContext.pendingAction,
        context: nextContext,
        aiConfigured: isAiConfigured(),
        source: 'deterministic',
      };
    }
    if (/^(nahi|nahin|no|cancel|mat karo|chhodo|रद्द|नहीं)$/i.test(clean)) {
      return {
        intent: 'cancel_pending',
        actionType: 'cancel_pending',
        detectedLanguage,
        replyLanguage,
        replyText: localizeText(replyLanguage, {
          hi: 'Theek hai, entry cancel kar di gayi. Database mein koi badlav nahi hua.',
          en: 'Cancelled. Nothing was saved to your database.',
          mr: 'रद्द केले. डेटाबेसमध्ये कोणताही बदल केलेला नाही.',
        }),
        context: { ...nextContext, pendingAction: null },
        aiConfigured: isAiConfigured(),
        source: 'deterministic',
      };
    }
  }

  // 2. Smart Calculator queries (always deterministic math)
  const isCalcQuestion =
    /(kitne ka|kitna hoga|rate kitna|calculate|hisab|gram|kg|kilo|litre|ml)/i.test(lower) &&
    /(agar|toh|if|for|kitne ka|kitna hoga|rate kitna)/i.test(lower) &&
    !/(udhaar|udhar|jama|de diye|diya|liya|bech|khata)/i.test(lower);

  if (isCalcQuestion) {
    const calc = parseCalculatorVoiceQuery(clean);
    if (calc) {
      const replyText = localizeText(replyLanguage, {
        hi: `Hisab: ${calc.formula}`,
        en: `Calculation: ${calc.formula}`,
        mr: `हिशोब: ${calc.formula}`,
        bn: `হিসাব: ${calc.formula}`,
        te: `లెక్క: ${calc.formula}`,
        ta: `கணக்கு: ${calc.formula}`,
        or: `ହିସାବ: ${calc.formula}`,
      });
      return {
        intent: 'calculator',
        actionType: 'read',
        detectedLanguage,
        replyLanguage,
        replyText,
        calculation: calc,
        context: { ...nextContext, pendingAction: null },
        aiConfigured: isAiConfigured(),
        source: 'deterministic',
      };
    }
  }

  // 3. Resolve customer (direct match OR pronoun reference from context)
  let customerMatches = findCustomerMatches(clean, customers);
  const usesPronoun = /\b(usne|uska|uski|uske|unhone|unka|unki|he|she|his|her|that customer)\b/i.test(lower);
  if (customerMatches.length === 0 && usesPronoun && nextContext.activeCustomerId) {
    const ctxCust = customers.find((c) => c.id === Number(nextContext.activeCustomerId));
    if (ctxCust) customerMatches = [ctxCust];
  }

  if (customerMatches.length > 1) {
    return {
      intent: 'clarify_customer',
      actionType: 'clarify',
      detectedLanguage,
      replyLanguage,
      replyText: localizeText(replyLanguage, {
        hi: `Is naam ke ${customerMatches.length} customer mile hain. Sahi customer chunein:`,
        en: `Found ${customerMatches.length} matching customers. Please select the right person:`,
        mr: `या नावाचे ${customerMatches.length} ग्राहक सापडले. योग्य ग्राहक निवडा:`,
      }),
      matches: customerMatches.map((c) => ({ id: c.id, name: c.name, balancePaise: c.balancePaise, phone: c.phone })),
      originalText: clean,
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  const matchedCustomer = customerMatches.length === 1 ? customerMatches[0] : null;
  if (matchedCustomer) {
    nextContext.activeCustomerId = matchedCustomer.id;
    nextContext.activeCustomerName = matchedCustomer.name;
  }

  const productMatches = findProductMatches(clean, products);
  const matchedProduct = productMatches.length === 1 ? productMatches[0] : null;

  // 4. Customer search / open khata / balance / payment history / transaction history
  if (/(khata kholo|open khata|open account|account kholo)/i.test(lower)) {
    if (matchedCustomer) {
      return {
        intent: 'open_khata',
        actionType: 'navigate',
        navigateTo: 'khata',
        customerId: matchedCustomer.id,
        detectedLanguage,
        replyLanguage,
        replyText: `${matchedCustomer.name} ka khata khol rahe hain. Abhi baaki udhaar: ${formatRupees(matchedCustomer.balancePaise)}.`,
        context: nextContext,
        aiConfigured: isAiConfigured(),
        source: 'deterministic',
      };
    }
    return {
      intent: 'open_khata',
      actionType: 'navigate',
      navigateTo: 'khata',
      detectedLanguage,
      replyLanguage,
      replyText: 'Udhaar Khata khol rahe hain.',
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(purani transactions|transaction history|history dikhao|pichhle|last week)/i.test(lower) && matchedCustomer) {
    if (/(payment|jama|diya|diye|paid)/i.test(lower)) {
      const pStats = getCustomerPaymentsInDays(shopId, matchedCustomer.id, 7);
      return {
        intent: 'customer_payments_query',
        actionType: 'read',
        detectedLanguage,
        replyLanguage,
        replyText: `${matchedCustomer.name} ne pichhle 7 din mein ${pStats.paymentCount} payment(s) mein kul ${formatRupees(pStats.totalPaidPaise)} jama kiye hain.`,
        reportData: pStats,
        context: nextContext,
        aiConfigured: isAiConfigured(),
        source: 'deterministic',
      };
    }
    const history = listTransactions(shopId, { customerId: matchedCustomer.id, limit: 8 });
    return {
      intent: 'customer_history',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText:
        history.length > 0
          ? `${matchedCustomer.name} ki pichhli ${history.length} transactions mil gayi hain.`
          : `${matchedCustomer.name} ki abhi koi transaction nahi hai.`,
      reportData: { transactions: history },
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(kitna udhaar|balance|baaki hai|baki hai|hisab|hisaab|pending udhaar)/i.test(lower) && matchedCustomer) {
    const ledger = getCustomerLedger(shopId, matchedCustomer.id);
    const bal = ledger.customer.balancePaise;
    return {
      intent: 'balance_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: localizeText(replyLanguage, {
        hi: `${matchedCustomer.name} ke account mein ${formatRupees(bal)} ka pending udhaar hai.`,
        en: `${matchedCustomer.name} has an outstanding balance of ${formatRupees(bal)}.`,
        mr: `${matchedCustomer.name} यांच्या खात्यावर ${formatRupees(bal)} उधार बाकी आहे.`,
      }),
      reportData: { customer: ledger.customer },
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // 5. Business Reports & Dashboard Queries via Voice
  if (/(pending balance|pending balances|kis kis ka|udhaar list|total outstanding|total udhaar)/i.test(lower)) {
    const pending = getPendingBalancesSummary(shopId);
    const totalDue = pending.reduce((sum, r) => sum + r.balancePaise, 0);
    return {
      intent: 'pending_balances_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText:
        pending.length > 0
          ? `Kul ${pending.length} customers par ${formatRupees(totalDue)} udhaar baaki hai: ${pending.slice(0, 4).map((p) => `${p.name} (${formatRupees(p.balancePaise)})`).join(', ')}.`
          : 'Abhi kisi bhi customer par koi udhaar baaki nahi hai.',
      reportData: { pending, totalDuePaise: totalDue },
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(product[- ]wise|product sales|kaun sa samaan|item[- ]wise)/i.test(lower)) {
    const prodSales = getProductWiseSales(shopId, 7);
    return {
      intent: 'product_sales_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText:
        prodSales.length > 0
          ? `Pichhle 7 din ki product-wise sale: ${prodSales.slice(0, 4).map((p) => `${p.productName}: ${p.totalQuantity} ${p.unit} (${formatRupees(p.totalRevenuePaise)})`).join(', ')}.`
          : 'Abhi itemized product sales record nahi hui hain.',
      reportData: { products: prodSales },
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(daily payment|payments received|kitna payment aaya|aaj ka payment)/i.test(lower)) {
    const payStats = getDailyPaymentsReceived(shopId, 1);
    return {
      intent: 'daily_payments_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: `Aaj ${payStats.count} repayment(s) mein kul ${formatRupees(payStats.totalPaidPaise)} prapt hue hain.`,
      reportData: payStats,
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(total sale|aaj ki sale|today'?s sale|kitni sale|daily transaction)/i.test(lower)) {
    const dash = getDashboard(shopId, 'today');
    return {
      intent: 'sales_query',
      actionType: 'read',
      detectedLanguage,
      replyLanguage,
      replyText: `Aaj ki kul sale ${formatRupees(dash.todaySalesPaise)} hai. Cash collected: ${formatRupees(dash.cashCollectedPaise)}, Expenses: ${formatRupees(dash.expensesPaise)}.`,
      reportData: { dashboard: dash },
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(check.*stock|available stock|stock dikhao|inventory)/i.test(lower)) {
    const low = products.filter((p) => p.isLowStock);
    return {
      intent: 'stock_check',
      actionType: 'navigate',
      navigateTo: 'stock',
      detectedLanguage,
      replyLanguage,
      replyText: `Kul ${products.length} items stock mein hain${low.length > 0 ? `, jinmein ${low.length} kam stock par hain: ${low.map((l) => `${l.name} (${l.stockQty} ${l.unit})`).join(', ')}` : '.'}`,
      reportData: { products },
      context: nextContext,
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(account update|edit customer|customer update)/i.test(lower) && matchedCustomer) {
    const draft = {
      intent: 'customer_update',
      customerId: String(matchedCustomer.id),
      name: matchedCustomer.name,
      phone: matchedCustomer.phone || '',
      locality: matchedCustomer.locality || '',
      notes: matchedCustomer.notes || '',
    };
    return {
      intent: 'customer_update',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${matchedCustomer.name} ki details edit karne ke liye form tayyar hai.`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(new customer|naya customer|add customer)/i.test(lower)) {
    const draft = { intent: 'customer_create', name: '', phone: '', locality: '', notes: '' };
    return {
      intent: 'customer_create',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: 'Naya customer add karne ke liye editable form tayyar hai.',
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  if (/(new product|naya product|add product)/i.test(lower)) {
    const draft = { intent: 'product_create', name: '', unit: 'kg', sellingRupees: '', stockQty: '0' };
    return {
      intent: 'product_create',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: 'Naya product add karne ke liye form tayyar hai.',
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // 6. Financial / Stock Transaction Intents (always produce an editable confirmation form!)
  const parts = extractPurchaseAndPaymentParts(clean, matchedProduct);
  const hasPaymentWords = /(jama|chuka|de diye|diya|diye|paid|payment|received|जमा|दिए|दिया|चुकता)/i.test(lower);
  const hasCreditWords = /(udhaar|udhar|credit|उधार)/i.test(lower);
  const hasPurchaseWords = /(liya|liye|li hai|khareeda|kharida|becha|bech|sold|लिया|ली|खरीदा|बेचा)/i.test(lower);
  const hasStockInWords = /(stock.*add|add.*stock|restock|stock in|आया|जोड़ो)/i.test(lower) || (/(add karo|jodo)/i.test(lower) && matchedProduct);
  const hasExpenseWords = /(kharcha|expense|bhada|bill|rent|payment made|खर्च|खर्चा|भाड़ा)/i.test(lower);
  const hasReminderWords = /(yaad|remind|reminder|याद दिलाना)/i.test(lower);

  const spokenUnknownName = !matchedCustomer ? extractSpokenCustomerCandidate(clean) : null;

  // Compound purchase (product + quantity, optionally with explicit rate and/or partial payment)
  if ((matchedProduct || parts.quantity) && (hasPurchaseWords || (hasPaymentWords && parts.quantity)) && !hasStockInWords) {
    const qty = parts.quantity || 1;
    const rateRupees = parts.rateRupees ?? (matchedProduct?.sellingPricePaise ? matchedProduct.sellingPricePaise / 100 : '');
    const calc =
      rateRupees !== '' && Number(rateRupees) > 0
        ? Math.round(qty * Number(rateRupees) * 100) / 100
        : '';
    const paid = parts.paidRupees || 0;
    const remaining = calc !== '' ? Math.max(0, calc - paid) : '';

    const draft = {
      intent: 'compound_sale',
      customerId: matchedCustomer ? String(matchedCustomer.id) : '',
      spokenCustomerName: spokenUnknownName || '',
      items: [
        {
          productId: matchedProduct ? String(matchedProduct.id) : '',
          productName: matchedProduct?.name || '',
          quantity: String(qty),
          unit: parts.unit || matchedProduct?.unit || 'kg',
          rateRupees: rateRupees !== '' ? String(rateRupees) : '',
        },
      ],
      totalRupees: calc !== '' ? String(calc) : '',
      paidRupees: String(paid),
      note: clean,
    };

    const rateNote =
      rateRupees === ''
        ? ' Product ka rate unknown hai — kripya form mein rate bharein.'
        : ` Kul: ₹${calc}, Jama: ₹${paid}, Baaki: ₹${remaining}.`;
    const missingCustNote =
      !matchedCustomer && spokenUnknownName
        ? ` Customer "${spokenUnknownName}" Khata mein nahi mila — kripya sahi customer chunein ya add karein.`
        : '';

    return {
      intent: 'compound_sale',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${matchedCustomer ? matchedCustomer.name : spokenUnknownName || 'Customer'} ki purchase entry form mein tayyar hai.${rateNote}${missingCustNote} Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // Payment received (without product purchase)
  if (hasPaymentWords && !hasPurchaseWords && !hasExpenseWords) {
    const amt = parts.paidRupees || parts.firstNumber || '';
    const draft = {
      intent: 'payment_received',
      customerId: matchedCustomer ? String(matchedCustomer.id) : '',
      spokenCustomerName: spokenUnknownName || '',
      amountRupees: amt ? String(amt) : '',
      note: clean,
      allowOverpayment: false,
    };
    const msg = matchedCustomer
      ? `${matchedCustomer.name} ka ₹${amt || '?'} payment record karne ke liye entry ready hai. Confirm karein?`
      : spokenUnknownName
        ? `"${spokenUnknownName}" Khata mein nahi mila. Sahi customer chunein aur ₹${amt || '?'} payment confirm karein.`
        : `₹${amt || '?'} payment entry tayyar hai. Customer chunein aur confirm karein.`;

    return {
      intent: 'payment_received',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: msg,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // Credit sale (Udhaar)
  if (hasCreditWords) {
    const amt = parts.firstNumber || '';
    const draft = {
      intent: 'credit_sale',
      customerId: matchedCustomer ? String(matchedCustomer.id) : '',
      spokenCustomerName: spokenUnknownName || '',
      amountRupees: amt ? String(amt) : '',
      note: clean,
    };
    return {
      intent: 'credit_sale',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: matchedCustomer
        ? `${matchedCustomer.name} ke naam ₹${amt || '?'} ka udhaar entry ready hai. Confirm karein?`
        : `"${spokenUnknownName || 'Customer'}" ke liye ₹${amt || '?'} udhaar entry ready hai. Customer select karke confirm karein.`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // Expense / Payment made
  if (hasExpenseWords) {
    const amt = parts.firstNumber || '';
    const draft = {
      intent: 'expense',
      amountRupees: amt ? String(amt) : '',
      category: /transport|bhada|auto/i.test(lower) ? 'Transport' : /bijli|electric/i.test(lower) ? 'Electricity' : 'General',
      note: clean,
    };
    return {
      intent: 'expense',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `₹${amt || '?'} ka ${draft.category} kharcha record karne ke liye form tayyar hai. Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // Stock in
  if (hasStockInWords) {
    const qty = parts.quantity || parts.firstNumber || '';
    const draft = {
      intent: 'stock_in',
      productId: matchedProduct ? String(matchedProduct.id) : '',
      quantity: qty ? String(qty) : '',
      unit: parts.unit || matchedProduct?.unit || 'pcs',
      note: clean,
    };
    return {
      intent: 'stock_in',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: `${matchedProduct?.name || 'Product'} mein ${qty || '?'} ${draft.unit} stock add karne ke liye form tayyar hai. Confirm karein?`,
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // Reminder
  if (hasReminderWords) {
    const draft = { intent: 'reminder_create', title: clean };
    return {
      intent: 'reminder_create',
      actionType: 'form',
      detectedLanguage,
      replyLanguage,
      replyText: 'Reminder save karne ke liye tayyar hai. Confirm karein?',
      formDraft: draft,
      context: { ...nextContext, pendingAction: draft },
      aiConfigured: isAiConfigured(),
      source: 'deterministic',
    };
  }

  // Optional Gemini fallback for free-form natural language if configured
  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = [
        'Extract Indian shopkeeper intent into strict JSON.',
        'Allowed intents: credit_sale, payment_received, sale, expense, compound_sale, stock_in, reminder_create, unknown.',
        `Customers: ${customers.map((c) => `${c.id}:${c.name}`).join(', ')}`,
        `Products: ${products.map((p) => `${p.id}:${p.name}(${p.unit},₹${p.sellingPricePaise / 100})`).join(', ')}`,
        `Sentence: ${JSON.stringify(clean)}`,
        'Return JSON: { intent, customerId, productId, quantity, rateRupees, paidRupees, amountRupees, category, replyText }.',
      ].join('\n');
      const res = await client.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const parsed = JSON.parse(res.text || '{}');
      if (parsed.intent && parsed.intent !== 'unknown') {
        const draft = {
          intent: parsed.intent,
          customerId: parsed.customerId ? String(parsed.customerId) : '',
          amountRupees: parsed.amountRupees ? String(parsed.amountRupees) : '',
          paidRupees: parsed.paidRupees ? String(parsed.paidRupees) : '0',
          category: parsed.category || 'General',
          note: clean,
        };
        return {
          intent: parsed.intent,
          actionType: 'form',
          detectedLanguage,
          replyLanguage,
          replyText: parsed.replyText || 'Entry preview tayyar hai. Confirm karein?',
          formDraft: draft,
          context: { ...nextContext, pendingAction: draft },
          aiConfigured: true,
          source: 'gemini',
        };
      }
    } catch {
      // Fall through cleanly
    }
  }

  return {
    intent: 'unknown',
    actionType: 'clarify',
    detectedLanguage,
    replyLanguage,
    replyText: localizeText(replyLanguage, {
      hi: 'Mujhe poora command samajh nahi aaya. Aap udhaar, payment, stock, hisab ya calculator pooch sakte hain — ya niche form mein edit karein.',
      en: 'I did not catch that clearly. Try asking about udhaar, payments, stock, sales, or price calculations.',
      mr: 'मला पूर्ण सूचना समजली नाही. उधार, पेमेंट, स्टॉक, हिशोब किंवा कॅल्क्युलेटर बद्दल विचारा.',
    }),
    formDraft: { intent: 'sale', amountRupees: parts.firstNumber ? String(parts.firstNumber) : '', category: 'Counter Sales', note: clean },
    context: nextContext,
    aiConfigured: isAiConfigured(),
    source: 'deterministic',
  };
}
