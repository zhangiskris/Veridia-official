import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { PrismaClient, User } from '@prisma/client';
import { getPrisma } from './db';
import {
  clearSessionCookie,
  clearStateCookie,
  createSessionToken,
  createState,
  parseCookies,
  SESSION_COOKIE,
  sessionSecret,
  setSessionCookie,
  setStateCookie,
  verifySessionToken,
  verifyState,
} from './session';
import { botToken, DiscordError, fetchDiscordUserByBot, sendBotDm } from './discord';

export const PERMISSIONS = [
  'announcements', 'submissions', 'wiki', 'symbols', 'settings',
  'pages', 'diplomacy', 'members', 'all',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface AuthedRequest extends Request {
  user?: User;
  permissions?: string[];
}

export function webOrigin(): string {
  return (process.env.WEB_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:3000').replace(/\/$/, '');
}

export function apiOrigin(): string {
  return (process.env.API_ORIGIN?.trim() || 'http://localhost:3001').replace(/\/$/, '');
}

function oauthConfig(): { clientId: string; clientSecret: string } | null {
  const clientId =
    process.env.DISCORD_LOGIN_CLIENT_ID?.trim() || process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret =
    process.env.DISCORD_LOGIN_CLIENT_SECRET?.trim() || process.env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export async function resolvePermissions(prisma: PrismaClient, user: User): Promise<string[]> {
  if (user.role === 'admin') return ['all'];
  const member = await prisma.discordMember.findUnique({ where: { discordId: user.discordId } });
  if (!member || member.roleIds.length === 0) return [];
  const roles = await prisma.discordRole.findMany({ where: { id: { in: member.roleIds } } });
  return [...new Set(roles.flatMap((r) => r.permissions))];
}

/** Discord IDs promoted to role=admin when their User row is first created.
 *  Bootstrap for the first administrator; afterwards role changes made in the
 *  admin backend stick (login never re-promotes an existing row).
 *  Override/extend via ADMIN_DISCORD_ID (comma-separated). */
export function bootstrapAdminIds(): string[] {
  const fromEnv = (process.env.ADMIN_DISCORD_ID ?? '')
    .split(',').map((v) => v.trim()).filter(Boolean);
  return [...new Set(['1104030386335531058', ...fromEnv])];
}

export function hasPermission(permissions: string[] | undefined, name: Permission): boolean {
  return Boolean(permissions && (permissions.includes('all') || permissions.includes(name)));
}

export async function logAudit(
  prisma: PrismaClient,
  actorDiscordId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  detail?: unknown,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorDiscordId,
        action,
        targetType,
        targetId,
        detail: detail === undefined ? undefined : (detail as object),
      },
    });
  } catch (error) {
    console.error('audit log failed', error);
  }
}

/** Requires a valid session; attaches req.user + req.permissions. */
export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  void (async () => {
    const session = verifySessionToken(parseCookies(req)[SESSION_COOKIE]);
    if (!session) {
      res.status(401).json({ error: 'not authenticated' });
      return;
    }
    const prisma = getPrisma();
    if (!prisma) {
      res.status(503).json({ error: 'database not configured' });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: session.uid } });
    if (!user || user.discordId !== session.discordId) {
      res.status(401).json({ error: 'not authenticated' });
      return;
    }
    req.user = user;
    req.permissions = await resolvePermissions(prisma, user);
    next();
  })().catch(next);
}

/** Resolves the session user without rejecting; null when logged out. */
export async function verifySessionUser(req: Request): Promise<User | null> {
  const session = verifySessionToken(parseCookies(req)[SESSION_COOKIE]);
  if (!session) return null;
  const prisma = getPrisma();
  if (!prisma) return null;
  const user = await prisma.user.findUnique({ where: { id: session.uid } });
  return user && user.discordId === session.discordId ? user : null;
}

export function requirePermission(name: Permission) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'not authenticated' });
      return;
    }
    if (!hasPermission(req.permissions, name)) {
      res.status(403).json({ error: `missing permission: ${name}` });
      return;
    }
    next();
  };
}

function publicUser(user: User) {
  return {
    id: user.id,
    discordId: user.discordId,
    discordName: user.discordName,
    avatar: user.avatar,
    email: user.email,
    role: user.role,
  };
}

async function issueSession(res: Response, user: User): Promise<boolean> {
  const token = createSessionToken(user.id, user.discordId);
  if (!token) return false;
  setSessionCookie(res, token);
  return true;
}

// ---- login-code fallback (in-memory, hashed) ----
interface CodeEntry { hash: string; expiresAt: number; attempts: number; lastSentAt: number }
const loginCodes = new Map<string, CodeEntry>();

function hashCode(discordId: string, code: string): string {
  return crypto.createHash('sha256').update(`${discordId}:${code}:${sessionSecret() ?? ''}`).digest('hex');
}

const discordIdSchema = z.string().regex(/^\d{17,20}$/, 'invalid discord id');

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/discord/start', (_req: Request, res: Response) => {
    const config = oauthConfig();
    if (!config) {
      res.status(503).json({ error: 'discord oauth not configured' });
      return;
    }
    const state = createState();
    if (!state) {
      res.status(503).json({ error: 'session secret not configured' });
      return;
    }
    setStateCookie(res, state.cookieValue);
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: `${apiOrigin()}/api/auth/discord/callback`,
      response_type: 'code',
      scope: 'identify email',
      state: state.state,
    });
    res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
  });

  router.get('/discord/callback', (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      const fail = (reason: string) => {
        clearStateCookie(res);
        res.redirect(`${webOrigin()}/admin?error=${encodeURIComponent(reason)}`);
      };
      const config = oauthConfig();
      if (!config) return fail('oauth_not_configured');
      const code = typeof req.query.code === 'string' ? req.query.code : undefined;
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      if (!code || !verifyState(req, state)) return fail('invalid_state');
      clearStateCookie(res);

      const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: `${apiOrigin()}/api/auth/discord/callback`,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!tokenRes.ok) return fail('token_exchange_failed');
      const token = (await tokenRes.json()) as { access_token: string };

      const userRes = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!userRes.ok) return fail('user_fetch_failed');
      const discordUser = (await userRes.json()) as {
        id: string; username: string; global_name?: string | null;
        avatar?: string | null; email?: string | null;
      };

      const prisma = getPrisma();
      if (!prisma) return fail('database_not_configured');
      const user = await prisma.user.upsert({
        where: { discordId: discordUser.id },
        create: {
          role: bootstrapAdminIds().includes(discordUser.id) ? 'admin' : 'user',
          discordId: discordUser.id,
          discordName: discordUser.global_name || discordUser.username,
          avatar: discordUser.avatar ?? null,
          email: discordUser.email ?? null,
        },
        update: {
          discordName: discordUser.global_name || discordUser.username,
          avatar: discordUser.avatar ?? null,
          email: discordUser.email ?? undefined,
        },
      });
      if (!(await issueSession(res, user))) return fail('session_secret_not_configured');
      await logAudit(prisma, user.discordId, 'auth.login.oauth', 'User', user.id);
      res.redirect(`${webOrigin()}/admin`);
    })().catch(next);
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: publicUser(req.user as User), permissions: req.permissions ?? [] });
  });

  router.post('/logout', (req: AuthedRequest, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.post('/code/request', (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      const parsed = z.object({ discordId: discordIdSchema }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid discord id' });
        return;
      }
      if (!botToken()) {
        res.status(503).json({ error: 'discord bot not configured' });
        return;
      }
      if (!sessionSecret()) {
        res.status(503).json({ error: 'session secret not configured' });
        return;
      }
      const { discordId } = parsed.data;
      const existing = loginCodes.get(discordId);
      if (existing && Date.now() - existing.lastSentAt < 60_000) {
        res.status(429).json({ error: 'please wait before requesting another code' });
        return;
      }
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      try {
        await sendBotDm(discordId, `【虛境民主共和國】官網後台登入驗證碼：${code}（10 分鐘內有效，請勿轉傳）`);
      } catch (error) {
        const status = error instanceof DiscordError ? error.status : 502;
        res.status(status === 503 ? 503 : 502).json({ error: 'failed to send login code via Discord DM' });
        return;
      }
      loginCodes.set(discordId, {
        hash: hashCode(discordId, code),
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
        lastSentAt: Date.now(),
      });
      res.json({ ok: true });
    })().catch(next);
  });

  router.post('/code/verify', (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      const parsed = z
        .object({ discordId: discordIdSchema, code: z.string().regex(/^\d{6}$/) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid discord id or code' });
        return;
      }
      const { discordId, code } = parsed.data;
      const entry = loginCodes.get(discordId);
      if (!entry || entry.expiresAt < Date.now()) {
        loginCodes.delete(discordId);
        res.status(401).json({ error: 'code expired or not requested' });
        return;
      }
      entry.attempts += 1;
      if (entry.attempts > 5) {
        loginCodes.delete(discordId);
        res.status(429).json({ error: 'too many attempts' });
        return;
      }
      const candidate = Buffer.from(hashCode(discordId, code));
      const expected = Buffer.from(entry.hash);
      if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
        res.status(401).json({ error: 'invalid code' });
        return;
      }
      loginCodes.delete(discordId);
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      const profile = await fetchDiscordUserByBot(discordId);
      const user = await prisma.user.upsert({
        where: { discordId },
        create: { role: bootstrapAdminIds().includes(discordId) ? 'admin' : 'user', discordId, discordName: profile?.username ?? discordId, avatar: profile?.avatar ?? null },
        update: profile ? { discordName: profile.username, avatar: profile.avatar } : {},
      });
      if (!(await issueSession(res, user))) {
        res.status(503).json({ error: 'session secret not configured' });
        return;
      }
      await logAudit(prisma, user.discordId, 'auth.login.code', 'User', user.id);
      const permissions = await resolvePermissions(prisma, user);
      res.json({ user: publicUser(user), permissions });
    })().catch(next);
  });

  return router;
}
