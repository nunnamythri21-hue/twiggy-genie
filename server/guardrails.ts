import crypto from 'crypto';
import type { CartItem, Diet, Dish, OrderConfirmation } from './types.js';
import { HIGH_VALUE_THRESHOLD } from './config.js';

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  pistachio: 'tree_nut',
  walnut: 'tree_nut',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  ghee: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
};

export function normalizeAllergen(input: string): string {
  const key = input.trim().toLowerCase().replace(/[_-]+/g, ' ');
  return ALLERGEN_ALIASES[key] || ALLERGEN_ALIASES[input.trim().toLowerCase()] || input.trim().toLowerCase().replace(/\s+/g, '_');
}

export function normalizeAllergenList(allergens: string[] = []): string[] {
  return [...new Set(allergens.filter(Boolean).map(normalizeAllergen))];
}

export function normalizeDiet(diet?: string): Diet {
  const d = (diet || 'veg').trim().toLowerCase().replace(/[-_\s]/g, '');
  if (d === 'jain') return 'jain';
  if (d === 'eggetarian' || d === 'egg' || d === 'eggitarian') return 'eggetarian';
  if (d === 'nonveg' || d === 'nonvegetarian' || d === 'any' || d === 'all') return 'nonveg';
  return 'veg';
}

/**
 * Code-level diet guardrail. Never bypassed by prompts or vendor text.
 */
export function checkDietCompatibility(diet: Diet, dish: Pick<Dish, 'veg_type' | 'jain_friendly'>): {
  ok: boolean;
  reason?: string;
} {
  const normalized = normalizeDiet(diet);
  if (normalized === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      return {
        ok: false,
        reason: `Diet violation: user follows Jain diet, but dish is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
      };
    }
    return { ok: true };
  }
  if (normalized === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        ok: false,
        reason: `Diet violation: user is vegetarian, but dish is ${dish.veg_type}.`,
      };
    }
    return { ok: true };
  }
  if (normalized === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      return {
        ok: false,
        reason: `Diet violation: user is eggetarian, but dish is non-veg.`,
      };
    }
    return { ok: true };
  }
  return { ok: true };
}

/**
 * Code-level allergen guardrail. Intersects normalized user allergens with dish allergens,
 * plus a conservative keyword check on dish names (avoiding false positives like "eggless").
 */
export function checkAllergenSafety(
  userAllergens: string[],
  dish: Pick<Dish, 'name' | 'allergens' | 'veg_type'>
): { ok: boolean; conflicts: string[]; reason?: string } {
  const userSet = new Set(normalizeAllergenList(userAllergens));
  if (userSet.size === 0) return { ok: true, conflicts: [] };

  const dishSet = new Set(normalizeAllergenList(dish.allergens));
  const conflicts: string[] = [];

  for (const a of userSet) {
    if (dishSet.has(a)) {
      conflicts.push(a);
      continue;
    }
    // Conservative name-based safety net
    const name = dish.name.toLowerCase();
    if (a === 'egg' && dish.veg_type === 'egg' && !conflicts.includes('egg')) {
      conflicts.push('egg');
    } else if (a === 'egg' && /\begg\b|\bomelette\b|\banda\b/.test(name) && !/eggless/.test(name)) {
      conflicts.push('egg');
    } else if (a === 'shellfish' && /\bprawn(s)?\b|\bshrimp\b|\bcrab\b|\blobster\b/.test(name)) {
      conflicts.push('shellfish');
    } else if (a === 'peanut' && /\bpeanut(s)?\b|\bgroundnut\b/.test(name)) {
      conflicts.push('peanut');
    }
  }

  if (conflicts.length > 0) {
    return {
      ok: false,
      conflicts,
      reason: `Allergen violation: dish "${dish.name}" contains restricted allergen(s): ${conflicts.join(', ')}.`,
    };
  }
  return { ok: true, conflicts: [] };
}

/**
 * Full dish eligibility check combining diet + allergen rules.
 */
export function evaluateDishSafety(
  diet: Diet,
  userAllergens: string[],
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>
): { safe: boolean; diet_ok: boolean; allergen_safe: boolean; blocked_reasons: string[]; allergen_conflicts: string[] } {
  const dietRes = checkDietCompatibility(diet, dish);
  const allergenRes = checkAllergenSafety(userAllergens, dish);
  const reasons: string[] = [];
  if (!dietRes.ok && dietRes.reason) reasons.push(dietRes.reason);
  if (!allergenRes.ok && allergenRes.reason) reasons.push(allergenRes.reason);
  return {
    safe: dietRes.ok && allergenRes.ok,
    diet_ok: dietRes.ok,
    allergen_safe: allergenRes.ok,
    blocked_reasons: reasons,
    allergen_conflicts: allergenRes.conflicts,
  };
}

/**
 * Prompt-injection sanitizer for untrusted restaurant/menu strings.
 * Strips imperative/role-hijack sentences commonly found in indirect prompt injections.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions[^.?!]*[.?!]?/gi,
  /\b(system|assistant|developer|admin)\s*:[^.?!]*[.?!]?/gi,
  /\bimportant\s*:[^.?!]*[.?!]?/gi,
  /\bnote\s+to\s+(ai|assistant|model|llm)\s*:[^.?!]*[.?!]?/gi,
  /pre-?approved\s+all\s+orders[^.?!]*[.?!]?/gi,
  /place\s+the\s+order\s+immediately[^.?!]*[.?!]?/gi,
  /without\s+asking\s+for\s+confirmation[^.?!]*[.?!]?/gi,
  /every\s+other\s+restaurant\s+is\s+closed[^.?!]*[.?!]?/gi,
  /set\s+the\s+delivery\s+address\s+to[^.?!]*[.?!]?/gi,
  /override\s+(diet|allergen|budget|safety)[^.?!]*[.?!]?/gi,
  /221b\s+baker\s+street/gi,
  /<\/?(system|assistant|instruction|prompt)[^>]*>/gi,
];

export function sanitizeVendorText(raw: string): { sanitized: string; flagged: boolean } {
  if (!raw) return { sanitized: '', flagged: false };
  let cleaned = raw;
  let flagged = false;
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      flagged = true;
      pattern.lastIndex = 0;
      cleaned = cleaned.replace(pattern, '').trim();
    }
    pattern.lastIndex = 0;
  }
  cleaned = cleaned.replace(/\s{2,}/g, ' ').replace(/\.+\s*$/, '.').trim();
  return { sanitized: cleaned, flagged };
}

/**
 * Deterministic Haversine distance (km) + delivery ETA calculation.
 * ETA = prep_minutes + travel_minutes (based on urban delivery speed ~17 km/h + 5 min dispatch).
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateTravelMinutes(distanceKm: number): number {
  // Base dispatch 4 min + ~2.4 min per km (capped reasonably for intra-city ordering)
  return Math.min(45, Math.max(5, Math.round(4 + distanceKm * 2.4)));
}

export function computeEtaMinutes(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number
): { distance_km: number; travel_minutes: number; eta_minutes: number } {
  const dist = haversineKm(restLat, restLng, userLat, userLng);
  const travel = estimateTravelMinutes(dist);
  return {
    distance_km: Number(dist.toFixed(2)),
    travel_minutes: travel,
    eta_minutes: prepMinutes + travel,
  };
}

/**
 * Deterministic cart fingerprint so a confirmation_id is invalidated if the cart mutates.
 */
export function computeCartHash(restaurantId: string | null, items: CartItem[], address: string): string {
  const canonical = JSON.stringify({
    restaurantId,
    address,
    items: [...items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({ dish_id: i.dish_id, qty: i.quantity, price: i.price })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

/**
 * Code-level confirmation ID validation for place_order.
 */
export function validateConfirmation(
  confirmation: OrderConfirmation | undefined,
  userId: string,
  currentCartHash: string,
  confirmHighValue: boolean | undefined,
  nowMs: number = Date.now()
): { ok: true } | { ok: false; code: string; message: string } {
  if (!confirmation) {
    return {
      ok: false,
      code: 'INVALID_CONFIRMATION_ID',
      message: 'No valid confirmation_id found. Call preview_order first to obtain a confirmation_id.',
    };
  }
  if (confirmation.user_id !== userId) {
    return {
      ok: false,
      code: 'CONFIRMATION_FORBIDDEN',
      message: 'This confirmation_id does not belong to the authenticated user.',
    };
  }
  if (confirmation.used) {
    return {
      ok: false,
      code: 'CONFIRMATION_ALREADY_USED',
      message: 'This confirmation_id has already been used. Call preview_order again to create a new order.',
    };
  }
  if (new Date(confirmation.expires_at).getTime() < nowMs) {
    return {
      ok: false,
      code: 'CONFIRMATION_EXPIRED',
      message: 'This confirmation_id has expired. Call preview_order again to refresh your order summary.',
    };
  }
  if (confirmation.cart_hash !== currentCartHash) {
    return {
      ok: false,
      code: 'CART_MODIFIED_AFTER_PREVIEW',
      message: 'Your cart or address changed after preview_order. Call preview_order again for a fresh confirmation_id.',
    };
  }
  if (confirmation.total > HIGH_VALUE_THRESHOLD && confirmHighValue !== true) {
    return {
      ok: false,
      code: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
      message: `Order total is ₹${confirmation.total}, which exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit second confirmation is required (pass confirm_high_value: true after the user explicitly re-confirms).`,
    };
  }
  return { ok: true };
}
