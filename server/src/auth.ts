import { Router, type NextFunction, type Request, type Response } from 'express';
import type { PrismaClient, User } from '@prisma/client';
import { getPrisma } from './db';
import {
  clearReturnCookie,
  clearSessionCookie,
  clearStateCookie,
  createSessionToken,
  createState,
  parseCookies,
  readReturnCookie,
  sanitizeReturnTo,
  SESSION_COOKIE,
  sessionSecret,
  setReturnCookie,
  setSessionCookie,
  setStateCookie,
  verifySessionToken,
  verifyState,
} from './session';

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

/** Admin role only (role = admin); permission holders / officers get 403. */
export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'not authenticated' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'admin only' });
    return;
  }
  next();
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

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/discord/start', (req: Request, res: Response) => {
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
    const returnTo = sanitizeReturnTo(req.query.returnTo);
    if (returnTo) setReturnCookie(res, returnTo);
    else clearReturnCookie(res);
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
      const returnTo = readReturnCookie(req);
      const fail = (reason: string) => {
        clearStateCookie(res);
        clearReturnCookie(res);
        const target = returnTo ?? '/admin';
        const sep = target.includes('?') ? '&' : '?';
        res.redirect(`${webOrigin()}${target}${sep}error=${encodeURIComponent(reason)}`);
      };
      const config = oauthConfig();
      if (!config) return fail('oauth_not_configured');
      const code = typeof req.query.code === 'string' ? req.query.code : undefined;
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      if (!code || !verifyState(req, state)) return fail('invalid_state');
      clearStateCookie(res);
      clearReturnCookie(res);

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
        discriminator?: string; avatar?: string | null; banner?: string | null;
        accent_color?: number | null; locale?: string; verified?: boolean;
        mfa_enabled?: boolean; premium_type?: number; public_flags?: number;
        email?: string | null;
      };
      const profile = {
        username: discordUser.username,
        globalName: discordUser.global_name ?? null,
        discriminator: discordUser.discriminator ?? null,
        banner: discordUser.banner ?? null,
        accentColor: discordUser.accent_color ?? null,
        locale: discordUser.locale ?? null,
        verified: discordUser.verified ?? null,
        mfaEnabled: discordUser.mfa_enabled ?? null,
        premiumType: discordUser.premium_type ?? null,
        publicFlags: discordUser.public_flags ?? null,
        lastLoginAt: new Date(),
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
          ...profile,
        },
        update: {
          discordName: discordUser.global_name || discordUser.username,
          avatar: discordUser.avatar ?? null,
          email: discordUser.email ?? undefined,
          ...profile,
        },
      });
      // Pre-binding: a traveler record may carry a Discord numeric ID before
      // that person ever logs in. On first login, bind it automatically.
      try {
        const already = await prisma.travelerRecord.findUnique({ where: { boundUserId: user.id } });
        if (!already) {
          const pending = await prisma.travelerRecord.findFirst({
            where: { discordId: user.discordId, boundUserId: null },
            orderBy: { createdAt: 'asc' },
          });
          if (pending) {
            await prisma.travelerRecord.update({ where: { id: pending.id }, data: { boundUserId: user.id } });
            await logAudit(prisma, user.discordId, 'traveler.auto_bind', 'TravelerRecord', pending.id);
          }
        }
      } catch { /* auto-bind must never block login */ }
      // Same pre-binding for citizen records.
      try {
        const alreadyCitizen = await prisma.citizenRecord.findUnique({ where: { boundUserId: user.id } });
        if (!alreadyCitizen) {
          const pendingCitizen = await prisma.citizenRecord.findFirst({
            where: { discordId: user.discordId, boundUserId: null },
            orderBy: { createdAt: 'asc' },
          });
          if (pendingCitizen) {
            await prisma.citizenRecord.update({ where: { id: pendingCitizen.id }, data: { boundUserId: user.id } });
            await logAudit(prisma, user.discordId, 'citizen.auto_bind', 'CitizenRecord', pendingCitizen.id);
          }
        }
      } catch { /* auto-bind must never block login */ }
      if (!(await issueSession(res, user))) return fail('session_secret_not_configured');
      await logAudit(prisma, user.discordId, 'auth.login.oauth', 'User', user.id);
      res.redirect(`${webOrigin()}${returnTo ?? '/admin'}`);
    })().catch(next);
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: publicUser(req.user as User), permissions: req.permissions ?? [] });
  });

  router.post('/logout', (req: AuthedRequest, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  return router;
}
