import { detectSpokenLanguage } from './languageDetector.js';

export const VOICE_EXAMPLES = [
  { label: 'Credit Sale', text: 'Ramesh ne 500 rupaye ka samaan udhaar liya' },
  { label: 'Payment', text: 'Ramesh ne 200 de diye' },
  { label: 'Cash Sale', text: 'Aaj 1,200 ki sale hui' },
  { label: 'Expense', text: 'Aaj 300 ka transport kharcha' },
  { label: 'Balance Check', text: 'Ramesh ji ka balance?' },
  { label: 'Stock In', text: 'Doodh ke 10 packet add karo' },
  { label: 'Stock Out Sale', text: 'Bread ke 4 packet bech diye' },
  { label: 'Reminder', text: 'Kal 9 baje supplier ko call yaad dilana' },
];

export function parseIntent(rawText, { customers = [], products = [] } = {}) {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();
  const detectedLanguage = detectSpokenLanguage(text);

  if (!text) {
    return {
      intent: 'unknown',
      detectedLanguage,
      customerMatches: [],
      productMatches: [],
      amountRupees: '',
      quantity: '',
      unit: '',
      category: 'General',
      title: '',
    };
  }

  const nums = [...lower.matchAll(/(\d[\d,]*(?:\.\d{1,2})?)/g)]
    .map((m) => m[1].replace(/,/g, ''))
    .filter((v) => Number(v) > 0);

  const customerMatches = customers.filter((c) => {
    const tokens = c.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    return tokens.some((t) => lower.includes(t));
  });

  const productMatches = products.filter((p) => {
    const tokens = p.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    return tokens.some((t) => lower.includes(t));
  });

  let intent = 'unknown';
  if (/(udhaar|udhar|credit|baki|बाकी|उधार|उधारी)/i.test(lower)) {
    intent = /(diya|diye|paid|jama|payment|जमा|दिए|दिया|भरे)/i.test(lower) ? 'payment_received' : 'credit_sale';
  } else if (/(balance|hisab|hisaab|kitna baki|कितना बाकी|बैलेंस)/i.test(lower)) {
    intent = 'balance_query';
  } else if (/(total sale|aaj ki sale|kitni sale|बिक्री|सेल कितना)/i.test(lower)) {
    intent = 'sales_query';
  } else if (/(kharcha|expense|bhada|bill|rent|खर्च|खर्चा|भाड़ा)/i.test(lower)) {
    intent = 'expense';
  } else if (/(stock.*add|add.*stock|khareeda|kharida|stock in|restock|स्टॉक.*जोड़|आया)/i.test(lower) || (/(add karo|jodo|जोड़ो|बढ़ाओ)/i.test(lower) && productMatches.length > 0)) {
    intent = 'stock_in';
  } else if (/(bech|becha|bechi|sold|stock out|बेच|बेचा|विक्री)/i.test(lower)) {
    intent = productMatches.length > 0 ? 'stock_out' : 'sale';
  } else if (/(yaad|remind|reminder|kal.*baje|याद दिलाना|रिमाइंडर)/i.test(lower)) {
    intent = 'reminder_create';
  } else if (/(diya|diye|paid|received|jama|दिए|दिया)/i.test(lower) && customerMatches.length > 0) {
    intent = 'payment_received';
  } else if (/(sale|bikri|बिक्री|सेल)/i.test(lower)) {
    intent = 'sale';
  }

  let unit = '';
  if (/\b(kg|kilo|किलो)\b/i.test(lower)) unit = 'kg';
  else if (/\b(g|gm|gram|ग्राम)\b/i.test(lower)) unit = 'g';
  else if (/\b(litre|liter|ltr|लीटर)\b/i.test(lower)) unit = 'litre';
  else if (/\b(ml|एमएल)\b/i.test(lower)) unit = 'ml';
  else if (/\b(packet|pkt|पैकेट)\b/i.test(lower)) unit = 'packet';
  else if (/\b(pcs|piece|पीस)\b/i.test(lower)) unit = 'pcs';

  const isMoney = ['credit_sale', 'payment_received', 'sale', 'expense'].includes(intent);
  const isStock = ['stock_in', 'stock_out'].includes(intent);

  return {
    intent,
    detectedLanguage,
    customerMatches,
    productMatches,
    customerId: customerMatches.length === 1 ? String(customerMatches[0].id) : '',
    productId: productMatches.length === 1 ? String(productMatches[0].id) : '',
    amountRupees: isMoney && nums[0] ? nums[0] : '',
    quantity: isStock && nums[0] ? nums[0] : '',
    unit: unit || (productMatches.length === 1 ? productMatches[0].unit : ''),
    category: intent === 'expense' ? (/transport|bhada|auto/i.test(lower) ? 'Transport' : 'General') : 'Counter Sales',
    title: intent === 'reminder_create' ? text : '',
  };
}
