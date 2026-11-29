/**
 * Frontend registry and real-time language auto-detector for all 7 supported languages:
 * Hindi, English, Bengali, Odia, Telugu, Tamil, and Marathi.
 */
export const SUPPORTED_LANGUAGES = [
  { code: 'hi', name: 'Hindi', nativeName: 'हिंदी', bcp47: 'hi-IN' },
  { code: 'en', name: 'English', nativeName: 'English', bcp47: 'en-IN' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', bcp47: 'or-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN' },
];

export const LANGUAGE_BY_CODE = Object.fromEntries(SUPPORTED_LANGUAGES.map((l) => [l.code, l]));

const MARATHI_DEVA = ['आहे', 'नाही', 'मला', 'माझ्या', 'तुम्ही', 'किती', 'दुकान', 'पैसे', 'काय', 'तांदूळ', 'साखर'];
const HINDI_DEVA = ['है', 'नहीं', 'मुझे', 'मेरा', 'आप', 'कितना', 'कितने', 'पैसे', 'रुपये', 'क्या', 'उधार', 'बाकी', 'चावल'];
const HINGLISH_LATIN = ['aaj', 'kal', 'udhaar', 'udhar', 'khata', 'rupaye', 'samaan', 'bech', 'liya', 'diya', 'diye', 'baki', 'kitna', 'kilo', 'chawal', 'doodh', 'kharcha', 'bataye', 'karo', 'yaad'];
const MARATHI_LATIN = ['aahe', 'ahe', 'nahi', 'mala', 'mazya', 'kasa', 'kiti', 'dile', 'ghetle', 'tandul', 'sakhar'];

export function detectSpokenLanguage(text, hintCode = 'hi') {
  const clean = String(text || '').trim();
  if (!clean) {
    return {
      code: LANGUAGE_BY_CODE[hintCode] ? hintCode : 'hi',
      confidence: 0,
      needsManualChoice: true,
      method: 'empty',
    };
  }

  const bn = (clean.match(/[\u0980-\u09FF]/g) || []).length;
  const or = (clean.match(/[\u0B00-\u0B7F]/g) || []).length;
  const te = (clean.match(/[\u0C00-\u0C7F]/g) || []).length;
  const ta = (clean.match(/[\u0B80-\u0BFF]/g) || []).length;
  const deva = (clean.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (clean.match(/[A-Za-z]/g) || []).length;

  const uniqueScripts = [
    ['bn', bn],
    ['or', or],
    ['te', te],
    ['ta', ta],
  ].sort((a, b) => b[1] - a[1]);

  if (uniqueScripts[0][1] >= 2) {
    return { code: uniqueScripts[0][0], confidence: 0.96, needsManualChoice: false, method: 'script' };
  }

  if (deva >= 2) {
    const mrHits = MARATHI_DEVA.filter((w) => clean.includes(w)).length;
    const hiHits = HINDI_DEVA.filter((w) => clean.includes(w)).length;
    if (mrHits > hiHits) return { code: 'mr', confidence: 0.86, needsManualChoice: false, method: 'devanagari_mr' };
    if (hiHits > mrHits) return { code: 'hi', confidence: 0.86, needsManualChoice: false, method: 'devanagari_hi' };
    return {
      code: hintCode === 'mr' ? 'mr' : 'hi',
      confidence: 0.55,
      needsManualChoice: true,
      method: 'devanagari_ambiguous',
    };
  }

  if (latin >= 2) {
    const words = clean.toLowerCase().split(/\s+/);
    const mrScore = words.filter((w) => MARATHI_LATIN.includes(w)).length;
    const hiScore = words.filter((w) => HINGLISH_LATIN.includes(w)).length;
    if (mrScore >= 2 && mrScore > hiScore) {
      return { code: 'mr', confidence: 0.78, needsManualChoice: false, method: 'romanized_mr' };
    }
    if (hiScore >= 1) {
      return { code: 'hi', confidence: hiScore >= 2 ? 0.85 : 0.68, needsManualChoice: hiScore < 2, method: 'hinglish' };
    }
    return { code: 'en', confidence: words.length >= 2 ? 0.84 : 0.62, needsManualChoice: words.length < 2, method: 'english' };
  }

  return {
    code: LANGUAGE_BY_CODE[hintCode] ? hintCode : 'hi',
    confidence: 0.35,
    needsManualChoice: true,
    method: 'fallback',
  };
}
