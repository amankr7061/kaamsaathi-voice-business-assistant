import { db } from '../db/database.js';
import { isSupportedLanguage, SUPPORTED_LANGUAGES } from '../config/languages.js';
import { badRequest, notFound } from '../utils/http.js';

export function getPublicSettings(shopId) {
  const shop = db
    .prepare(
      `SELECT id, name, preferred_language AS preferredLanguage,
              auto_detect_language AS autoDetectLanguage,
              voice_reply AS voiceReply,
              is_demo_data AS isDemoData
       FROM shops WHERE id = ?`,
    )
    .get(shopId);
  if (!shop) throw notFound('Shop not found');

  return {
    shopId: shop.id,
    shopName: shop.name,
    preferredLanguage: isSupportedLanguage(shop.preferredLanguage) ? shop.preferredLanguage : 'hi',
    autoDetectLanguage: Boolean(shop.autoDetectLanguage),
    voiceReply: Boolean(shop.voiceReply),
    isDemoData: Boolean(shop.isDemoData),
    supportedLanguages: SUPPORTED_LANGUAGES,
  };
}

export function updateSettings(shopId, payload = {}) {
  const existing = db.prepare(`SELECT * FROM shops WHERE id = ?`).get(shopId);
  if (!existing) throw notFound('Shop not found');

  let nextName = existing.name;
  let nextLang = existing.preferred_language;
  let nextAuto = existing.auto_detect_language;
  let nextVoice = existing.voice_reply;

  if (payload.preferredLanguage !== undefined) {
    if (!isSupportedLanguage(payload.preferredLanguage)) {
      throw badRequest('Unsupported preferred language.', { preferredLanguage: 'invalid' });
    }
    nextLang = payload.preferredLanguage;
  }
  if (payload.autoDetectLanguage !== undefined) {
    nextAuto = payload.autoDetectLanguage ? 1 : 0;
  }
  if (payload.voiceReply !== undefined) {
    nextVoice = payload.voiceReply ? 1 : 0;
  }
  if (payload.shopName !== undefined) {
    const cleanName = String(payload.shopName).trim();
    if (!cleanName || cleanName.length < 2) {
      throw badRequest('Shop name must be at least 2 characters.', { shopName: 'invalid' });
    }
    nextName = cleanName.slice(0, 80);
  }

  db.prepare(
    `UPDATE shops
     SET name = ?, preferred_language = ?, auto_detect_language = ?, voice_reply = ?
     WHERE id = ?`,
  ).run(nextName, nextLang, nextAuto, nextVoice, shopId);

  return getPublicSettings(shopId);
}
