import { Router, type NextFunction, type Response } from 'express';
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
  nationality: optionalText(200),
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
                  { residencePermitNo: { contains: q, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        },
        orderBy: [{ status: 'asc' }, { entryDate: 'desc' }, { createdAt: 'desc' }],
      });
      res.json(items);
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const input = parse(createSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const item = await prisma.travelerRecord.create({
        data: {
          ...toData(input),
          name: input.name,
          source: 'manual',
          createdByDiscordId: req.user!.discordId,
          createdByName: req.user!.discordName,
        } as never,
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
      const item = await prisma.travelerRecord.create({
        data: {
          name: submission.applicantName,
          discordHandle: submission.discordHandle || null,
          status: '已入境',
          source: 'submission',
          sourceSubmissionId: submission.id,
          note: `由${submission.template.title}轉入`,
          createdByDiscordId: req.user!.discordId,
          createdByName: req.user!.discordName,
        },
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
      const item = await prisma.travelerRecord.update({
        where: { id: req.params.id },
        data: toData(input) as never,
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
