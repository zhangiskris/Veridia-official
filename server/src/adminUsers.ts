import { Router, type NextFunction, type Response } from 'express';
import { getPrisma } from './db';
import { requireAdmin, requireAuth, type AuthedRequest } from './auth';

/** 已透過 Discord 帳號登入的人: admin-only list for identity checks.
 *  Only Discord public profile fields are returned (no email). */
export function createAdminUsersRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireAdmin);
  router.get('/', (req: AuthedRequest, res: Response, next: NextFunction) => {
    void (async () => {
      const prisma = getPrisma();
      if (!prisma) { res.status(503).json({ error: 'database not configured' }); return; }
      const users = await prisma.user.findMany({
        orderBy: [{ lastLoginAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        select: {
          id: true, discordId: true, discordName: true, username: true,
          globalName: true, discriminator: true, avatar: true, banner: true,
          accentColor: true, locale: true, verified: true, mfaEnabled: true,
          premiumType: true, publicFlags: true, role: true,
          createdAt: true, updatedAt: true, lastLoginAt: true,
          _count: { select: { submissions: true } },
          travelerRecord: { select: { id: true, name: true, residencePermitNo: true, status: true } },
        },
      });
      res.json(users);
    })().catch(next);
  });
  return router;
}
