import { migrate } from './db.js';
import { seedIfEmpty } from './seed.js';
import { createApp } from './app.js';

migrate();
const seeded = seedIfEmpty();

const app = createApp();
const port = Number(process.env.PORT || 4000);

app.listen(port, () => {
  console.log(`KaamSaathi API listening on http://localhost:${port}`);
  if (seeded) console.log('Seeded fictional demo shop data (Sharma Kirana Store).');
});
