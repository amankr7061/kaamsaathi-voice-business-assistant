import 'dotenv/config';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT || 4050),
  dbPath: process.env.DB_PATH || path.join(process.cwd(), 'data', 'kaamsaathi.db'),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5175,http://localhost:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  geminiApiKey: (() => {
    const raw = (process.env.GEMINI_API_KEY || '').trim();
    if (!raw || raw === 'your_api_key_here') return '';
    return raw;
  })(),
};

export function isAiConfigured() {
  return Boolean(config.geminiApiKey);
}
