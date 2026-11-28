import { migrate } from './db.js';
import { seedIfEmpty } from './seed.js';

migrate();
const seeded = seedIfEmpty();
console.log(seeded ? 'Demo data inserted.' : 'Database already has data — nothing to do.');
