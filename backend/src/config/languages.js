/**
 * Supported languages for KaamSaathi:
 * Hindi, English, Bengali, Odia, Telugu, Tamil, and Marathi (7th language confirmed by owner).
 */
export const SUPPORTED_LANGUAGES = [
  {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिंदी',
    bcp47: 'hi-IN',
    speechHint: 'hi-IN',
  },
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    bcp47: 'en-IN',
    speechHint: 'en-IN',
  },
  {
    code: 'bn',
    name: 'Bengali',
    nativeName: 'বাংলা',
    bcp47: 'bn-IN',
    speechHint: 'bn-IN',
  },
  {
    code: 'or',
    name: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    bcp47: 'or-IN',
    speechHint: 'or-IN',
  },
  {
    code: 'te',
    name: 'Telugu',
    nativeName: 'తెలుగు',
    bcp47: 'te-IN',
    speechHint: 'te-IN',
  },
  {
    code: 'ta',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    bcp47: 'ta-IN',
    speechHint: 'ta-IN',
  },
  {
    code: 'mr',
    name: 'Marathi',
    nativeName: 'मराठी',
    bcp47: 'mr-IN',
    speechHint: 'mr-IN',
  },
];

export const LANGUAGE_MAP = new Map(SUPPORTED_LANGUAGES.map((lang) => [lang.code, lang]));

export function isSupportedLanguage(code) {
  return LANGUAGE_MAP.has(code);
}

const MARATHI_DEVANAGARI_CUES = [
  'आहे', 'नाही', 'मला', 'माझ्या', 'तुम्ही', 'किती', 'दुकान', 'पैसे', 'काय',
  'घेतले', 'दिले', 'उधार', 'बाकी', 'तांदूळ', 'साखर', 'दूध', 'कसे', 'होते',
];

const HINDI_DEVANAGARI_CUES = [
  'है', 'नहीं', 'मुझे', 'मेरा', 'आप', 'कितना', 'कितने', 'दुकान', 'पैसे', 'रुपये',
  'क्या', 'लिया', 'दिया', 'दिए', 'उधार', 'बाकी', 'चावल', 'चीनी', 'दूध', 'कैसे', 'हुई',
];

const HINGLISH_LATIN_CUES = [
  'aaj', 'kal', 'udhaar', 'udhar', 'khata', 'rupaye', 'rupee', 'rs', 'samaan',
  'bech', 'liya', 'liye', 'diya', 'diye', 'baki', 'baaki', 'kitna', 'kitne',
  'kilo', 'chawal', 'doodh', 'atta', 'daal', 'tel', 'hisab', 'hisaab', 'kharcha',
  'batao', 'bataye', 'karo', 'yaad', 'dilana', 'mein', 'ke', 'ka', 'ki', 'ne', 'se',
];

const MARATHI_LATIN_CUES = [
  'aahe', 'ahe', 'nahi', 'mala', 'mazya', 'kasa', 'kiti', 'dile', 'ghetle',
  'udhar', 'tandul', 'sakhar', 'krupa', 'dhanyavad', 'kay',
];

/**
 * Detect language from spoken transcript or typed text.
 * Returns { code, confidence, method, needsManualSelection, candidates }.
 */
export function detectLanguage(text, hintCode = '') {
  const clean = String(text || '').trim();
  if (!clean) {
    return {
      code: isSupportedLanguage(hintCode) ? hintCode : 'hi',
      confidence: 0,
      method: 'empty',
      needsManualSelection: true,
      candidates: ['hi', 'en'],
    };
  }

  // Check unique Unicode blocks first.
  const counts = {
    bn: (clean.match(/[\u0980-\u09FF]/g) || []).length,
    or: (clean.match(/[\u0B00-\u0B7F]/g) || []).length,
    te: (clean.match(/[\u0C00-\u0C7F]/g) || []).length,
    ta: (clean.match(/[\u0B80-\u0BFF]/g) || []).length,
    deva: (clean.match(/[\u0900-\u097F]/g) || []).length,
    latin: (clean.match(/[A-Za-z]/g) || []).length,
  };

  const scriptEntries = [
    ['bn', counts.bn],
    ['or', counts.or],
    ['te', counts.te],
    ['ta', counts.ta],
  ].sort((a, b) => b[1] - a[1]);

  if (scriptEntries[0][1] >= 2) {
    return {
      code: scriptEntries[0][0],
      confidence: 0.96,
      method: 'script',
      needsManualSelection: false,
      candidates: [scriptEntries[0][0]],
    };
  }

  // Devanagari script is shared by Hindi and Marathi.
  if (counts.deva >= 2) {
    const mrHits = MARATHI_DEVANAGARI_CUES.filter((w) => clean.includes(w)).length;
    const hiHits = HINDI_DEVANAGARI_CUES.filter((w) => clean.includes(w)).length;
    if (mrHits > hiHits) {
      return {
        code: 'mr',
        confidence: mrHits >= 2 ? 0.88 : 0.72,
        method: 'devanagari_lexical',
        needsManualSelection: mrHits === 0,
        candidates: ['mr', 'hi'],
      };
    }
    if (hiHits > mrHits) {
      return {
        code: 'hi',
        confidence: hiHits >= 2 ? 0.88 : 0.74,
        method: 'devanagari_lexical',
        needsManualSelection: false,
        candidates: ['hi', 'mr'],
      };
    }
    const preferred = hintCode === 'mr' ? 'mr' : 'hi';
    return {
      code: preferred,
      confidence: 0.55,
      method: 'devanagari_ambiguous',
      needsManualSelection: true,
      candidates: ['hi', 'mr'],
    };
  }

  // Latin script: differentiate English vs romanized Hindi/Marathi.
  if (counts.latin >= 2) {
    const tokens = clean.toLowerCase().split(/\s+/);
    const hiScore = tokens.filter((t) => HINGLISH_LATIN_CUES.includes(t)).length;
    const mrScore = tokens.filter((t) => MARATHI_LATIN_CUES.includes(t)).length;

    if (mrScore >= 2 && mrScore > hiScore) {
      return {
        code: 'mr',
        confidence: 0.76,
        method: 'romanized_cues',
        needsManualSelection: false,
        candidates: ['mr', 'hi', 'en'],
      };
    }
    if (hiScore >= 1) {
      return {
        code: 'hi',
        confidence: hiScore >= 2 ? 0.84 : 0.68,
        method: 'hinglish_cues',
        needsManualSelection: hiScore < 2,
        candidates: ['hi', 'en'],
      };
    }
    return {
      code: 'en',
      confidence: tokens.length >= 2 ? 0.85 : 0.62,
      method: 'latin_english',
      needsManualSelection: tokens.length < 2,
      candidates: ['en', 'hi'],
    };
  }

  return {
    code: isSupportedLanguage(hintCode) ? hintCode : 'hi',
    confidence: 0.35,
    method: 'fallback',
    needsManualSelection: true,
    candidates: ['hi', 'en'],
  };
}

/**
 * Offline phrasebook entries for common kirana shop conversations when AI key is not configured.
 */
export const OFFLINE_PHRASEBOOK = [
  {
    key: 'rice_price',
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
    key: 'balance_check',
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
  {
    key: 'thank_you',
    matches: ['thank', 'dhanyavad', 'shukriya', 'धन्यवाद', 'ধন্যবাদ', 'ଧନ୍ୟବାଦ', 'ధన్యవాదాలు', 'நன்றி'],
    translations: {
      hi: 'धन्यवाद, फिर आइएगा।',
      en: 'Thank you, please visit again.',
      bn: 'ধন্যবাদ, আবার আসবেন।',
      or: 'ଧନ୍ୟବାଦ, ପୁଣି ଆସିବେ।',
      te: 'ధన్యవాదాలు, మళ్లీ రండి.',
      ta: 'நன்றி, மீண்டும் வாருங்கள்.',
      mr: 'धन्यवाद, पुन्हा या.',
    },
  },
  {
    key: 'pack_order',
    matches: ['pack', 'samaan', 'order', 'सामान', 'पैक', 'জিনিস', 'ସାମଗ୍ରୀ', 'సరుకులు', 'பொருட்கள்'],
    translations: {
      hi: 'आपका सामान पैक हो रहा है।',
      en: 'Your items are being packed.',
      bn: 'আপনার জিনিস প্যাক করা হচ্ছে।',
      or: 'ଆପଣଙ୍କ ସାମଗ୍ରୀ ପ୍ୟାକ୍ ହେଉଛି।',
      te: 'మీ సరుకులు ప్యాక్ అవుతున్నాయి.',
      ta: 'உங்கள் பொருட்கள் பேக் செய்யப்படுகின்றன.',
      mr: 'तुमचे सामान पॅक केले जात आहे.',
    },
  },
];
