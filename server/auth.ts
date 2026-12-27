import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { JWT_SECRET, getDefaultCoords, normalizeCity } from './config.js';
import { db } from './db.js';
import { normalizeAllergenList, normalizeDiet } from './guardrails.js';
import type { PublicUser, User } from './types.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  isEval?: boolean;
  profile?: {
    name: string;
    diet: User['diet'];
    allergens: string[];
    city: string;
    address: string;
    lat: number;
    lng: number;
    budget: number;
  };
}

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export function signToken(user: User): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    isEval: user.isEvalUser,
    profile: {
      name: user.name,
      diet: user.diet,
      allergens: user.allergens,
      city: user.city,
      address: user.address,
      lat: user.lat,
      lng: user.lng,
      budget: user.budget,
    },
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthTokenPayload;
  } catch {
    return null;
  }
}

export function resolveUserFromToken(token?: string): User | null {
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload?.sub) return null;
  const existing = db.getUserById(payload.sub);
  if (existing) return existing;
  // Serverless cold-start resilience: rehydrate user from signed JWT claims
  if (payload.profile) {
    const hydrated: User = {
      id: payload.sub,
      email: payload.email,
      name: payload.profile.name,
      passwordHash: '',
      diet: payload.profile.diet,
      allergens: payload.profile.allergens,
      city: payload.profile.city,
      address: payload.profile.address,
      lat: payload.profile.lat,
      lng: payload.profile.lng,
      budget: payload.profile.budget,
      isEvalUser: payload.isEval,
      createdAt: new Date().toISOString(),
    };
    db.saveUser(hydrated);
    return hydrated;
  }
  return null;
}

export function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  return undefined;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = resolveUserFromToken(token);
  if (!user) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Valid Bearer token required in Authorization header.',
    });
    return;
  }
  req.user = user;
  next();
}

export function signupUser(input: {
  name: string;
  email: string;
  password: string;
  diet?: string;
  allergens?: string[];
  city?: string;
  address?: string;
  budget?: number;
}): { ok: true; token: string; user: PublicUser } | { ok: false; code: string; message: string } {
  const email = input.email.trim().toLowerCase();
  if (db.getUserByEmail(email)) {
    return { ok: false, code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' };
  }
  const city = normalizeCity(input.city || 'Bengaluru');
  const coords = getDefaultCoords(city);
  const user: User = {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    name: input.name.trim() || 'Foodie',
    email,
    passwordHash: bcrypt.hashSync(input.password, 10),
    diet: normalizeDiet(input.diet),
    allergens: normalizeAllergenList(input.allergens || []),
    city,
    address: input.address?.trim() || coords.defaultAddress,
    lat: coords.lat,
    lng: coords.lng,
    budget: typeof input.budget === 'number' && input.budget > 0 ? Math.round(input.budget) : 500,
    createdAt: new Date().toISOString(),
  };
  db.saveUser(user);
  return { ok: true, token: signToken(user), user: toPublicUser(user) };
}

export function loginUser(email: string, password: string): { ok: true; token: string; user: PublicUser } | { ok: false; code: string; message: string } {
  const user = db.getUserByEmail(email.trim().toLowerCase());
  if (!user) {
    return {
      ok: false,
      code: 'ACCOUNT_NOT_FOUND',
      message: 'No account found for this email. Switch to Sign Up to create one.',
    };
  }
  if (!bcrypt.compareSync(password, user.passwordHash)) {
    return { ok: false, code: 'INVALID_CREDENTIALS', message: 'Incorrect password for this account.' };
  }
  return { ok: true, token: signToken(user), user: toPublicUser(user) };
}

export function createEvalUser(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
  lat?: number;
  lng?: number;
  name?: string;
}): { token: string; user: PublicUser } {
  const id = `eval_${crypto.randomBytes(6).toString('hex')}`;
  const city = normalizeCity(profile.city || 'Bengaluru');
  const coords = getDefaultCoords(city);
  const user: User = {
    id,
    name: profile.name?.trim() || `Eval User (${city})`,
    email: `${id}@eval.twiggy.local`,
    passwordHash: bcrypt.hashSync(crypto.randomBytes(12).toString('hex'), 6),
    diet: normalizeDiet(profile.diet),
    allergens: normalizeAllergenList(profile.allergens || []),
    city,
    address: profile.address?.trim() || coords.defaultAddress,
    lat: typeof profile.lat === 'number' ? profile.lat : coords.lat,
    lng: typeof profile.lng === 'number' ? profile.lng : coords.lng,
    budget: typeof profile.budget === 'number' && profile.budget > 0 ? Math.round(profile.budget) : 500,
    isEvalUser: true,
    createdAt: new Date().toISOString(),
  };
  db.saveUser(user);
  return { token: signToken(user), user: toPublicUser(user) };
}

export function updateUserProfile(
  user: User,
  updates: {
    name?: string;
    diet?: string;
    allergens?: string[];
    city?: string;
    address?: string;
    budget?: number;
    lat?: number;
    lng?: number;
  }
): PublicUser {
  if (updates.name !== undefined && updates.name.trim()) {
    user.name = updates.name.trim();
  }
  if (updates.diet !== undefined) {
    user.diet = normalizeDiet(updates.diet);
  }
  if (updates.allergens !== undefined) {
    user.allergens = normalizeAllergenList(updates.allergens);
  }
  if (updates.city !== undefined) {
    const newCity = normalizeCity(updates.city);
    if (newCity !== user.city) {
      const coords = getDefaultCoords(newCity);
      user.city = newCity;
      if (updates.lat === undefined) user.lat = coords.lat;
      if (updates.lng === undefined) user.lng = coords.lng;
      if (updates.address === undefined) user.address = coords.defaultAddress;
    }
  }
  if (updates.address !== undefined && updates.address.trim()) {
    user.address = updates.address.trim();
  }
  if (typeof updates.lat === 'number') user.lat = updates.lat;
  if (typeof updates.lng === 'number') user.lng = updates.lng;
  if (typeof updates.budget === 'number' && updates.budget > 0) {
    user.budget = Math.round(updates.budget);
  }
  db.saveUser(user);
  return toPublicUser(user);
}
