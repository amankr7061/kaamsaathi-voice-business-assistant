import { config, isAiConfigured } from './config/env.js';
import { migrate } from './db/database.js';
import { seedIfEmpty } from './db/seed.js';
import { createApp } from './app.js';

migrate();
const seeded = seedIfEmpty();

const app = createApp();

app.listen(config.port, () => {
  console.log(`KaamSaathi API listening on http://localhost:${config.port}`);
  console.log(`AI service status: ${isAiConfigured() ? 'configured (Gemini)' : 'not configured (offline mode active)'}`);
  if (seeded) console.log('Seeded fictional demo shop data (Sharma Kirana Store).');
});
