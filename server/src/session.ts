import crypto from 'crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE = 'vdr_session';
export const STATE_COOKIE = 'vdr_oauth_state';
export const RETURN_COOKIE = 'vdr_oauth_return';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function sessionSecret(): string | null {
  return process.env.SESSION_SECRET?.trim() || null;
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export interface SessionPayload {
  uid: string;
  discordId: string;
  exp: number;
}

export function createSessionToken(uid: string, discordId: string): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload: SessionPayload = { uid, discordId, exp: Date.now() + SESSION_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  const secret = sessionSecret();
  if (!secret || !token) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature || !safeEqual(signature, sign(body, secret))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || !payload.discordId || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function cookieSameSite(): 'none' | 'lax' {
  // web 與 api 是不同 onrender.com 子網域（跨站），session cookie 需 SameSite=None 才能在 fetch 帶上
  return cookieSecure() ? 'none' : 'lax';
}

function cookieSecure(): boolean {
  const origin = process.env.API_ORIGIN ?? '';
  if (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) return false;
  return true;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: cookieSameSite(),
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: cookieSecure(), sameSite: cookieSameSite(), path: '/' });
}

export function createState(): { state: string; cookieValue: string } | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const state = crypto.randomBytes(24).toString('base64url');
  return { state, cookieValue: `${state}.${sign(state, secret)}` };
}

export function setStateCookie(res: Response, value: string): void {
  res.cookie(STATE_COOKIE, value, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: cookieSameSite(),
    path: '/',
    maxAge: 10 * 60 * 1000,
  });
}

export function verifyState(req: Request, state: string | undefined): boolean {
  const secret = sessionSecret();
  if (!secret || !state) return false;
  const cookie = parseCookies(req)[STATE_COOKIE];
  if (!cookie) return false;
  const [value, signature] = cookie.split('.');
  return value === state && Boolean(signature) && safeEqual(signature, sign(value, secret));
}

export function clearStateCookie(res: Response): void {
  res.clearCookie(STATE_COOKIE, { httpOnly: true, secure: cookieSecure(), sameSite: cookieSameSite(), path: '/' });
}

/** Strict same-site path check for post-login returnTo (no open redirect):
 *  must be an absolute path on this site, no scheme/host/backslash tricks. */
export function sanitizeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const path = value.trim();
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  if (path.length > 300) return null;
  if (/[\\\s<>"']/.test(path)) return null;
  if (path.includes('://')) return null;
  // Only allow known public routes as return targets.
  if (!/^\/(forms\/[a-z0-9]+(?:-[a-z0-9]+)*|forms|admin|wiki|allies|submissions\/[A-Za-z0-9_-]+)?(\?[A-Za-z0-9_=&%+.-]*)?$/.test(path)) {
    return null;
  }
  return path;
}

/** Signed returnTo cookie, set at OAuth start, read once at callback. */
export function setReturnCookie(res: Response, returnTo: string): void {
  const secret = sessionSecret();
  if (!secret) return;
  const body = Buffer.from(returnTo).toString('base64url');
  res.cookie(RETURN_COOKIE, `${body}.${sign(body, secret)}`, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: cookieSameSite(),
    path: '/',
    maxAge: 10 * 60 * 1000,
  });
}

export function readReturnCookie(req: Request): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const cookie = parseCookies(req)[RETURN_COOKIE];
  if (!cookie) return null;
  const [body, signature] = cookie.split('.');
  if (!body || !signature || !safeEqual(signature, sign(body, secret))) return null;
  try {
    return sanitizeReturnTo(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function clearReturnCookie(res: Response): void {
  res.clearCookie(RETURN_COOKIE, { httpOnly: true, secure: cookieSecure(), sameSite: cookieSameSite(), path: '/' });
}
