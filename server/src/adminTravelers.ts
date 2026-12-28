import { randomBytes } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getPrisma } from './db';
import { logAudit, requireAdmin, requireAuth, type AuthedRequest } from './auth';

/** 入境旅客歸檔: admin-role-only traveler archive (manual entries plus
 *  one-click import from an approved residency submission). */

export const TRAVELER_STATUSES = ['已入境', '已離境'] as const;

function wrap(handler: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };
}

const optionalText = (max: number) =>
  z
    .union([z.string().max(max), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v?.trim() ? v.trim() : null));

const optionalDate = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式需為 YYYY-MM-DD'), z.null()])
  .optional();

const createSchema = z.object({
  name: z.string().trim().min(1, '姓名必填').max(200),
  discordHandle: optionalText(200),
  discordId: optionalText(64),
  nationality: optionalText(500),
  origin: optionalText(200),
  residencePermitNo: optionalText(200),
  entryDate: optionalDate,
  exitDate: optionalDate,
  status: z.enum(TRAVELER_STATUSES).default('已入境'),
  note: optionalText(2000),
});

const updateSchema = createSchema.partial();
const statusSchema = z.object({ status: z.enum(TRAVELER_STATUSES) });

type TravelerInput = z.infer<typeof createSchema> | z.infer<typeof updateSchema>;

function toData(input: TravelerInput): Record<string, unknown> {
  const data: Record<string, unknown> = { ...input };
  if (input.entryDate !== undefined) {
    data.entryDate = input.entryDate ? new Date(`${input.entryDate}T00:00:00+08:00`) : undefined;
    if (data.entryDate === undefined) delete data.entryDate;
  }
  if (input.exitDate !== undefined) {
    data.exitDate = input.exitDate ? new Date(`${input.exitDate}T00:00:00+08:00`) : null;
  }
  return data;
}

function parse<T>(schema: z.ZodType<T>, body: unknown, res: Response): T | null {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
    return null;
  }
  return parsed.data;
}

const BOUND_USER_SELECT = { id: true, discordId: true, discordName: true, avatar: true } as const;
const WITH_BOUND_USER = { boundUser: { select: BOUND_USER_SELECT } } as const;

const bindSchema = z.object({ userId: z.string().trim().min(1).max(200) });

/** Residence permit numbers use a fixed VDR-D prefix (stored uppercase). Legacy VDR- numbers still resolve in public lookup. */
export function normalizePermitNo(raw: string): string {
  const v = raw.trim().toUpperCase().replace(/\s+/g, '');
  return v.startsWith('VDR-') ? v : `VDR-D${v}`;
}
function isValidPermitNo(v: string): boolean {
  return /^VDR-D[A-Z0-9][A-Z0-9-]*$/.test(v);
}
/** Returns an error message, or null when the permit number may be saved.
 *  `unchanged` exempts legacy numbers that predate the VDR- format. */
async function permitError(
  prisma: ReturnType<typeof getPrisma>,
  permitNo: string | null | undefined,
  selfId?: string,
  unchanged = false,
): Promise<string | null> {
  if (!permitNo) return null;
  if (!unchanged && !isValidPermitNo(permitNo)) {
    return '居留證號格式需為 VDR-D 開頭，例如 VDR-D20260001';
  }
  const dup = await prisma!.travelerRecord.findFirst({
    where: { residencePermitNo: permitNo, ...(selfId ? { id: { not: selfId } } : {}) },
    select: { name: true },
  });
  if (dup) return `居留證號 ${permitNo} 已被旅客「${dup.name}」使用`;
  return null;
}

export function createAdminTravelersRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireAdmin);

  router.get(
    '/',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const items = await prisma.travelerRecord.findMany({
        where: {
          ...(status && (TRAVELER_STATUSES as readonly string[]).includes(status)
            ? { status }
            : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: 'insensitive' as const } },
                  { discordHandle: { contains: q, mode: 'insensitive' as const } },
                  { nationality: { contains: q, mode: 'insensitive' as const } },
                  { origin: { contains: q, mode: 'insensitive' as const } },
                  { residencePermitNo: { contains: q, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        },
        orderBy: [{ status: 'asc' }, { entryDate: 'desc' }, { createdAt: 'desc' }],
        include: WITH_BOUND_USER,
      });
      res.json(items.map(({ verifyToken: _omit, ...rest }) => rest));
    }),
  );

  /** Registered Discord accounts an admin can bind to a traveler. */
  router.get(
    '/bindable-users',
    wrap(async (_req, res) => {
      const prisma = getPrisma()!;
      const users = await prisma.user.findMany({
        orderBy: [{ discordName: 'asc' }],
        select: {
          ...BOUND_USER_SELECT,
          travelerRecord: { select: { id: true, name: true } },
        },
      });
      res.json(users);
    }),
  );

  /** QR anti-counterfeit token: created lazily, rotatable to revoke old cards. */
  router.get(
    '/:id/barcode-token',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const record = await prisma.travelerRecord.findUnique({ where: { id: req.params.id } });
      if (!record) { res.status(404).json({ error: '查無此旅客' }); return; }
      if (!record.residencePermitNo) { res.status(400).json({ error: '此旅客尚未填居留證號' }); return; }
      const token = record.verifyToken ?? randomBytes(12).toString('base64url');
      if (!record.verifyToken) {
        await prisma.travelerRecord.update({ where: { id: record.id }, data: { verifyToken: token } });
      }
      res.json({ residencePermitNo: record.residencePermitNo, qrContent: `VDR1.${record.residencePermitNo}.${token}` });
    }),
  );

  router.post(
    '/:id/barcode-token/rotate',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const record = await prisma.travelerRecord.findUnique({ where: { id: req.params.id } });
      if (!record) { res.status(404).json({ error: '查無此旅客' }); return; }
      if (!record.residencePermitNo) { res.status(400).json({ error: '此旅客尚未填居留證號' }); return; }
      const token = randomBytes(12).toString('base64url');
      await prisma.travelerRecord.update({ where: { id: record.id }, data: { verifyToken: token } });
      await logAudit(prisma, req.user!.discordId, 'traveler.barcode_token_rotate', 'TravelerRecord', record.id);
      res.json({ residencePermitNo: record.residencePermitNo, qrContent: `VDR1.${record.residencePermitNo}.${token}` });
    }),
  );

  router.put(
    '/:id/bind',
    wrap(async (req, res) => {
      const input = parse(bindSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const [traveler, user] = await Promise.all([
        prisma.travelerRecord.findUnique({ where: { id: req.params.id } }),
        prisma.user.findUnique({ where: { id: input.userId } }),
      ]);
      if (!traveler) { res.status(404).json({ error: '找不到這筆旅客檔案' }); return; }
      if (!user) { res.status(404).json({ error: '找不到這個官網帳號' }); return; }
      const conflict = await prisma.travelerRecord.findUnique({
        where: { boundUserId: user.id },
      });
      if (conflict && conflict.id !== traveler.id) {
        res.status(409).json({ error: `這個帳號已綁定旅客「${conflict.name}」，請先解除綁定` });
        return;
      }
      const item = await prisma.travelerRecord.update({
        where: { id: traveler.id },
        data: { boundUserId: user.id },
        include: WITH_BOUND_USER,
      });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.bind', 'TravelerRecord', traveler.id, { userId: user.id });
      res.json(item);
    }),
  );

  router.delete(
    '/:id/bind',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const traveler = await prisma.travelerRecord.findUnique({ where: { id: req.params.id } });
      if (!traveler) { res.status(404).json({ error: '找不到這筆旅客檔案' }); return; }
      const item = await prisma.travelerRecord.update({
        where: { id: traveler.id },
        data: { boundUserId: null },
        include: WITH_BOUND_USER,
      });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.unbind', 'TravelerRecord', traveler.id);
      res.json(item);
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const input = parse(createSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      if (input.residencePermitNo) {
        if (!input.residencePermitNo.trim().toUpperCase().startsWith('VDR-D')) {
          res.status(400).json({ error: '居留證號格式需為 VDR-D 開頭，例如 VDR-D20260001' });
          return;
        }
        input.residencePermitNo = normalizePermitNo(input.residencePermitNo);
        const err = await permitError(prisma, input.residencePermitNo);
        if (err) { res.status(409).json({ error: err }); return; }
      }
      const item = await prisma.travelerRecord.create({
        data: {
          ...toData(input),
          name: input.name,
          source: 'manual',
          createdByDiscordId: req.user!.discordId,
          createdByName: req.user!.discordName,
        } as never,
        include: WITH_BOUND_USER,
      });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.create', 'TravelerRecord', item.id);
      res.status(201).json(item);
    }),
  );

  /** Import an approved residency （居留證申請） submission into the archive. */
  router.post(
    '/from-submission/:submissionId',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const submission = await prisma.formSubmission.findUnique({
        where: { id: req.params.submissionId },
        include: { template: { select: { title: true, slug: true } } },
      });
      if (!submission) {
        res.status(404).json({ error: '找不到這筆申請' });
        return;
      }
      if (submission.formSlug !== 'residency' || submission.status !== '已通過') {
        res.status(400).json({ error: '只有已通過的居留證申請可以轉入歸檔' });
        return;
      }
      const existing = await prisma.travelerRecord.findFirst({
        where: { sourceSubmissionId: submission.id },
      });
      if (existing) {
        res.status(409).json({ error: '這筆申請已經轉入歸檔了' });
        return;
      }
      let boundUserId: string | null = null;
      if (submission.submitterUserId) {
        const already = await prisma.travelerRecord.findUnique({
          where: { boundUserId: submission.submitterUserId },
        });
        if (!already) boundUserId = submission.submitterUserId;
      }
      const item = await prisma.travelerRecord.create({
        data: {
          boundUserId,
          name: submission.applicantName,
          discordHandle: submission.discordHandle || null,
          status: '已入境',
          source: 'submission',
          sourceSubmissionId: submission.id,
          note: `由${submission.template.title}轉入`,
          createdByDiscordId: req.user!.discordId,
          createdByName: req.user!.discordName,
        },
        include: WITH_BOUND_USER,
      });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.import', 'TravelerRecord', item.id, {
        submissionId: submission.id,
      });
      res.status(201).json(item);
    }),
  );

  router.put(
    '/:id',
    wrap(async (req, res) => {
      const input = parse(updateSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const existing = await prisma.travelerRecord.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      if (input.residencePermitNo !== undefined && input.residencePermitNo) {
        const unchanged = input.residencePermitNo === existing.residencePermitNo;
        if (!unchanged && !input.residencePermitNo.trim().toUpperCase().startsWith('VDR-D')) {
          res.status(400).json({ error: '居留證號格式需為 VDR-D 開頭，例如 VDR-D20260001' });
          return;
        }
        if (!unchanged) input.residencePermitNo = normalizePermitNo(input.residencePermitNo);
        const err = await permitError(prisma, input.residencePermitNo, existing.id, unchanged);
        if (err) { res.status(409).json({ error: err }); return; }
      }
      const item = await prisma.travelerRecord.update({
        where: { id: req.params.id },
        data: toData(input) as never,
        include: WITH_BOUND_USER,
      });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.update', 'TravelerRecord', req.params.id);
      res.json(item);
    }),
  );

  router.patch(
    '/:id/status',
    wrap(async (req, res) => {
      const input = parse(statusSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const existing = await prisma.travelerRecord.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const now = new Date();
      const item = await prisma.travelerRecord.update({
        where: { id: req.params.id },
        data:
          input.status === '已離境'
            ? { status: input.status, exitDate: existing.exitDate ?? now }
            : { status: input.status, exitDate: null, entryDate: now },
        include: WITH_BOUND_USER,
      });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.status', 'TravelerRecord', req.params.id, {
        status: input.status,
      });
      res.json(item);
    }),
  );

  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const existing = await prisma.travelerRecord.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      await prisma.travelerRecord.delete({ where: { id: req.params.id } });
      await logAudit(prisma, req.user!.discordId, 'TravelerRecord.delete', 'TravelerRecord', req.params.id);
      res.json({ ok: true });
    }),
  );

  return router;
}

/* ------------------------------------------------------------------ */
/* Public entry-status lookup: exact residence-permit number (masked) */
/* or the logged-in account's own bound record.                       */
/* ------------------------------------------------------------------ */

function maskName(name: string): string {
  const chars = [...name.trim()];
  if (chars.length === 0) return '**';
  return `${chars[0]}**`;
}

// Simple per-IP rate limit for the public lookup (anti enumeration).
const lookupHits = new Map<string, number[]>();
function lookupRateLimited(req: Request): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const hits = (lookupHits.get(ip) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  lookupHits.set(ip, hits);
  if (lookupHits.size > 5000) lookupHits.clear();
  return hits.length > 30;
}

const lookupSchema = z.object({
  residencePermitNo: z.string().trim().min(1, '請輸入居留證號').max(200),
  verifyToken: z.string().trim().max(200).optional(),
});

export function createTravelerStatusRouter(): Router {
  const router = Router();

  router.post(
    '/traveler-status',
    wrap(async (req, res) => {
      if (lookupRateLimited(req)) {
        res.status(429).json({ error: '查詢次數過多，請稍後再試' });
        return;
      }
      const input = parse(lookupSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const normalized = normalizePermitNo(input.residencePermitNo);
      const variants = [normalized, normalized.replace(/^VDR-D/, 'VDR-'), normalized.replace(/^VDR-(?!D)/, 'VDR-D')];
      const record = await prisma.travelerRecord.findFirst({
        where: { residencePermitNo: { in: [...new Set(variants)] } },
        orderBy: { updatedAt: 'desc' },
        select: { name: true, discordHandle: true, discordId: true, residencePermitNo: true, nationality: true, origin: true, status: true, entryDate: true, exitDate: true, note: true, verifyToken: true,
          boundUser: { select: { discordId: true, discordName: true, username: true, globalName: true, discriminator: true, avatar: true, banner: true, locale: true, verified: true, mfaEnabled: true, premiumType: true, role: true, createdAt: true, lastLoginAt: true, _count: { select: { submissions: true } } } },
        },
      });
      if (!record) {
        res.json({ found: false });
        return;
      }
      const verified = Boolean(input.verifyToken && record.verifyToken && input.verifyToken === record.verifyToken);
      res.json({
        found: true,
        verified,
        tokenChecked: Boolean(input.verifyToken),
        ...(verified
          ? {
              fullName: record.name,
              discordHandle: record.discordHandle,
              discordId: record.discordId,
              residencePermitNo: record.residencePermitNo,
              note: record.note,
              boundUser: record.boundUser,
            }
          : {}),
        name: maskName(record.name),
        nationality: record.nationality,
        origin: record.origin,
        status: record.status,
        entryDate: record.entryDate,
        exitDate: record.exitDate,
      });
    }),
  );

  router.get(
    '/my-traveler-status',
    requireAuth,
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const record = await prisma.travelerRecord.findUnique({
        where: { boundUserId: req.user!.id },
        select: {
          name: true,
          residencePermitNo: true,
          nationality: true,
          origin: true,
          status: true,
          entryDate: true,
          exitDate: true,
        },
      });
      res.json({ bound: Boolean(record), record });
    }),
  );

  return router;
}
