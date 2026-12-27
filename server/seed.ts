import { db } from './db.js';

db.init();
db.persistNow();
const stats = db.getStats();
console.log('Seeded Twiggy Genie database:', stats);
