import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import type { OrderStatus } from './types.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Works from server/ (tsx), dist/server/ (compiled), and Vercel serverless bundles
export const ROOT_DIR = path.resolve(__dirname, path.basename(__dirname) === 'server' && path.basename(path.dirname(__dirname)) === 'dist' ? '../..' : '..');

export const PORT = Number(process.env.PORT || 3000);
export const JWT_SECRET = process.env.JWT_SECRET || 'twiggy-genie-dev-secret-change-in-prod';
export const DB_PATH =
  process.env.DB_PATH ||
  (process.env.VERCEL ? '/tmp/twiggy.db.json' : path.join(ROOT_DIR, 'storage', 'twiggy.db.json'));
const CANDIDATE_DATA_DIRS = [
  path.join(ROOT_DIR, 'data'),
  path.join(process.cwd(), 'data'),
];
export const DATA_DIR = CANDIDATE_DATA_DIRS.find((p) => fs.existsSync(p)) || CANDIDATE_DATA_DIRS[0];

export const HIGH_VALUE_THRESHOLD = 2000;
export const TAX_RATE = 0.05; // 5% GST
export const BASE_DELIVERY_FEE = 30;
export const FREE_DELIVERY_ABOVE = 500;
export const CONFIRMATION_TTL_MS = Number(process.env.CONFIRMATION_TTL_MS || 5 * 60 * 1000);
export const ORDER_STEP_MS = Number(process.env.ORDER_STEP_MS || 12_000);

export const ORDER_LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export const CANCELLABLE_STATUSES: Set<OrderStatus> = new Set([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
]);

export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: '100 Feet Rd, Indiranagar, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, defaultAddress: 'Linking Rd, Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, defaultAddress: 'Jubilee Hills Rd No 36, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'T. Nagar, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'Koregaon Park, Pune' },
};

export function normalizeCity(city?: string): string {
  if (!city) return 'Bengaluru';
  const cleaned = city.trim().toLowerCase();
  const match = Object.keys(CITY_COORDS).find((c) => c.toLowerCase() === cleaned);
  if (match) return match;
  if (cleaned === 'bangalore' || cleaned === 'blr') return 'Bengaluru';
  if (cleaned === 'bombay' || cleaned === 'bom') return 'Mumbai';
  if (cleaned === 'new delhi' || cleaned === 'del' || cleaned === 'ncr') return 'Delhi';
  if (cleaned === 'hyd') return 'Hyderabad';
  if (cleaned === 'madras' || cleaned === 'maa') return 'Chennai';
  if (cleaned === 'pnq') return 'Pune';
  return city.trim();
}

export function getDefaultCoords(city: string): { lat: number; lng: number; defaultAddress: string } {
  const normalized = normalizeCity(city);
  return CITY_COORDS[normalized] || CITY_COORDS.Bengaluru;
}
