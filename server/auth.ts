import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from '../src/lib/types';

// Ephemeral fallback key hanya di memori untuk mode pratinjau lokal
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(mode: 'supabase' | 'preview' = 'supabase'): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return crypto
      .createHmac('sha256', serviceKey)
      .update('siposyandu-session-signing-v1')
      .digest('hex');
  }

  if (mode === 'preview' && (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production')) {
    const scope =
      process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.VERCEL_URL ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      'siposyandu-preview-demo-scope';
    return crypto
      .createHmac('sha256', scope)
      .update('siposyandu-vercel-preview-demo-v1')
      .digest('hex');
  }

  return EPHEMERAL_SECRET;
}

export const SESSION_COOKIE_NAME = 'siposyandu_session';

export interface SessionPayload {
  userId: string;
  role: UserRole;
  mode: 'supabase' | 'preview';
  supabaseAccessToken?: string;
  exp: number;
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret(payload.mode))
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;

  let parsed: SessionPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    return null;
  }

  if (parsed.mode !== 'supabase' && parsed.mode !== 'preview') {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(parsed.mode))
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  if (!parsed.exp || Date.now() > parsed.exp) {
    return null;
  }
  return parsed;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

/**
 * Rate limiter sliding-window dasar untuk endpoint sensitif (login, bootstrap, ganti password).
 */
interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);

    if (bucket.timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan. Silakan tunggu beberapa menit sebelum mencoba lagi.',
      });
      return;
    }

    bucket.timestamps.push(now);
    rateBuckets.set(key, bucket);
    next();
  };
}

/**
 * Perlindungan CSRF untuk endpoint mutasi berbasis cookie:
 * Memeriksa kecocokan Origin/Host atau header kustom X-Requested-With.
 */
export function verifyMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }

  const customHeader = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const rawHost =
    (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || '';
  const host = rawHost.split(',')[0].trim();

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host && customHeader === 'SIPOSYANDU') {
        next();
        return;
      }
    } catch {
      // Origin tidak valid
    }
    res.status(403).json({ error: 'Permintaan lintas origin tidak diizinkan.' });
    return;
  }

  if (customHeader === 'SIPOSYANDU') {
    next();
    return;
  }

  res.status(403).json({ error: 'Header verifikasi permintaan tidak ditemukan.' });
}
