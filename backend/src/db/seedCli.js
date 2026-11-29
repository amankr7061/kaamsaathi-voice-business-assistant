import { migrate } from './database.js';
import { seedIfEmpty } from './seed.js';

migrate();
const seeded = seedIfEmpty();
console.log(seeded ? 'Seeded fictional demo shop data (Sharma Kirana Store).' : 'Database already contains records; skipped seeding.');
