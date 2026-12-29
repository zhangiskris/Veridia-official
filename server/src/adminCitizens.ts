import { randomBytes, randomInt } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getPrisma } from './db';
import { logAudit, requireAdmin, requireAuth, type AuthedRequest } from './auth';

/** 國民資料歸檔: admin-role-only citizen archive.
 *  ID card number is fixed: VDR-C + 9 digits.
 *  Passport number is a pure random 9 digits (MRZ field), reissuable;
 *  revoked numbers stay in history and never get reused.
 *  Both carry a QR anti-counterfeit token: VDR1.<number>.<token>. */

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

const createSchema = z.object({
  name: z.string().trim().min(1, '姓名必填').max(200),
  discordHandle: optionalText(200),
  discordId: optionalText(64),
  nationality: optionalText(500),
  note: optionalText(2000),
  idCardNo: optionalText(32),
  generateIdCard: z.boolean().optional(),
  passportNo: optionalText(32),
  generatePassport: z.boolean().optional(),
});
const updateSchema = createSchema.partial();
const bindSchema = z.object({ userId: z.string().trim().min(1).max(200) });
const passportSchema = z.object({ passportNo: optionalText(32) });
const DOC_STATUSES = ['有效', '已作廢'] as const;
const docStatusSchema = z.object({ status: z.enum(DOC_STATUSES), passportId: z.string().trim().min(1).max(200).optional() });

function parse<T>(schema: z.ZodType<T>, body: unknown, res: Response): T | null {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
    return null;
  }
  return parsed.data;
}

const BOUND_USER_SELECT = { id: true, discordId: true, discordName: true, avatar: true } as const;
const WITH_RELATIONS = {
  boundUser: { select: BOUND_USER_SELECT },
  passports: { orderBy: { issuedAt: 'desc' as const } },
} as const;

type CitizenRow = {
  idVerifyToken?: string | null;
  passports?: Array<{ verifyToken?: string | null } & Record<string, unknown>>;
} & Record<string, unknown>;

/** Never leak anti-counterfeit tokens in list/detail responses. */
function stripTokens<T extends CitizenRow>(row: T): Omit<T, 'idVerifyToken'> {
  const { idVerifyToken: _omit, passports, ...rest } = row;
  return {
    ...rest,
    ...(passports
      ? { passports: passports.map(({ verifyToken: _t, ...p }) => p) }
      : {}),
  } as Omit<T, 'idVerifyToken'>;
}

export function normalizeIdCardNo(raw: string): string {
  const v = raw.trim().toUpperCase().replace(/\s+/g, '');
  return v.startsWith('VDR-C') ? v : `VDR-C${v.replace(/^VDR-?/, '')}`;
}
const ID_CARD_RE = /^VDR-C\d{9}$/;
const PASSPORT_RE = /^\d{9}$/;

function random9(): string {
  return String(randomInt(0, 1_000_000_000)).padStart(9, '0');
}

type Prisma = NonNullable<ReturnType<typeof getPrisma>>;

async function freshIdCardNo(prisma: Prisma): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const candidate = `VDR-C${random9()}`;
    const dup = await prisma.citizenRecord.findUnique({ where: { idCardNo: candidate } });
    if (!dup) return candidate;
  }
  throw new Error('id card number generation exhausted');
}

async function freshPassportNo(prisma: Prisma): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const candidate = random9();
    // Check all history: a revoked number must never be reissued to anyone,
    // otherwise old-passport lookup could not report 已作廢 unambiguously.
    const dup = await prisma.citizenPassport.findUnique({ where: { passportNo: candidate } });
    if (!dup) return candidate;
  }
  throw new Error('passport number generation exhausted');
}

async function idCardError(
  prisma: Prisma,
  idCardNo: string | null | undefined,
  selfId?: string,
): Promise<string | null> {
  if (!idCardNo) return null;
  if (!ID_CARD_RE.test(idCardNo)) return '身分證號格式需為 VDR-C 加 9 碼數字，例如 VDR-C123456789';
  const dup = await prisma.citizenRecord.findFirst({
    where: { idCardNo, ...(selfId ? { id: { not: selfId } } : {}) },
    select: { name: true },
  });
  if (dup) return `身分證號 ${idCardNo} 已被國民「${dup.name}」使用`;
  return null;
}

async function passportError(prisma: Prisma, passportNo: string): Promise<string | null> {
  if (!PASSPORT_RE.test(passportNo)) return '護照號碼需為 9 碼數字';
  const dup = await prisma.citizenPassport.findUnique({
    where: { passportNo },
    include: { citizen: { select: { name: true } } },
  });
  if (dup) {
    return `護照號碼 ${passportNo} 已被國民「${dup.citizen.name}」使用${dup.status === '已作廢' ? '（已作廢，作廢號碼不可重用）' : ''}`;
  }
  return null;
}

export function createAdminCitizensRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireAdmin);

  router.get(
    '/',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const items = await prisma.citizenRecord.findMany({
        where: q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' as const } },
                { discordHandle: { contains: q, mode: 'insensitive' as const } },
                { discordId: { contains: q } },
                { nationality: { contains: q, mode: 'insensitive' as const } },
                { idCardNo: { contains: q, mode: 'insensitive' as const } },
                { passports: { some: { passportNo: { contains: q } } } },
              ],
            }
          : {},
        orderBy: [{ createdAt: 'desc' }],
        include: WITH_RELATIONS,
      });
      res.json(items.map((item) => stripTokens(item as CitizenRow)));
    }),
  );

  router.get(
    '/bindable-users',
    wrap(async (_req, res) => {
      const prisma = getPrisma()!;
      const users = await prisma.user.findMany({
        orderBy: [{ discordName: 'asc' }],
        select: { ...BOUND_USER_SELECT, citizenRecord: { select: { id: true, name: true } } },
      });
      res.json(users);
    }),
  );

  /** Candidate number for the form's one-click generate button (not reserved;
   *  uniqueness is re-checked on save). */
  router.get(
    '/generate-number',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const kind = req.query.kind === 'passport' ? 'passport' : 'id';
      const number = kind === 'passport' ? await freshPassportNo(prisma) : await freshIdCardNo(prisma);
      res.json({ kind, number });
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const input = parse(createSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      let idCardNo: string | null = null;
      if (input.idCardNo) {
        idCardNo = normalizeIdCardNo(input.idCardNo);
        const err = await idCardError(prisma, idCardNo);
        if (err) { res.status(409).json({ error: err }); return; }
      } else if (input.generateIdCard) {
        idCardNo = await freshIdCardNo(prisma);
      }
      let passportNo: string | null = null;
      if (input.passportNo) {
        passportNo = input.passportNo.trim();
        const err = await passportError(prisma, passportNo);
        if (err) { res.status(409).json({ error: err }); return; }
      } else if (input.generatePassport) {
        passportNo = await freshPassportNo(prisma);
      }
      const item = await prisma.citizenRecord.create({
        data: {
          name: input.name,
          discordHandle: input.discordHandle ?? null,
          discordId: input.discordId ?? null,
          nationality: input.nationality ?? null,
          note: input.note ?? null,
          idCardNo,
          createdByDiscordId: req.user!.discordId,
          createdByName: req.user!.discordName,
          ...(passportNo ? { passports: { create: { passportNo } } } : {}),
        },
        include: WITH_RELATIONS,
      });
      await logAudit(prisma, req.user!.discordId, 'CitizenRecord.create', 'CitizenRecord', item.id);
      res.status(201).json(stripTokens(item as CitizenRow));
    }),
  );

  router.put(
    '/:id',
    wrap(async (req, res) => {
      const input = parse(updateSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const existing = await prisma.citizenRecord.findUnique({ where: { id: req.params.id } });
      if (!existing) { res.status(404).json({ error: 'not found' }); return; }
      const data: Record<string, unknown> = {};
      for (const key of ['name', 'discordHandle', 'discordId', 'nationality', 'note'] as const) {
        if (input[key] !== undefined) data[key] = input[key];
      }
      if (input.idCardNo !== undefined) {
        if (input.idCardNo) {
          const normalized = normalizeIdCardNo(input.idCardNo);
          const err = await idCardError(prisma, normalized, existing.id);
          if (err) { res.status(409).json({ error: err }); return; }
          data.idCardNo = normalized;
        } else if (input.generateIdCard && !existing.idCardNo) {
          data.idCardNo = await freshIdCardNo(prisma);
        } else {
          data.idCardNo = null;
        }
      } else if (input.generateIdCard && !existing.idCardNo) {
        data.idCardNo = await freshIdCardNo(prisma);
      }
      const item = await prisma.citizenRecord.update({
        where: { id: existing.id },
        data: data as never,
        include: WITH_RELATIONS,
      });
      await logAudit(prisma, req.user!.discordId, 'CitizenRecord.update', 'CitizenRecord', existing.id);
      res.json(stripTokens(item as CitizenRow));
    }),
  );

  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const existing = await prisma.citizenRecord.findUnique({ where: { id: req.params.id } });
      if (!existing) { res.status(404).json({ error: 'not found' }); return; }
      await prisma.citizenRecord.delete({ where: { id: existing.id } });
      await logAudit(prisma, req.user!.discordId, 'CitizenRecord.delete', 'CitizenRecord', existing.id);
      res.json({ ok: true });
    }),
  );

  router.put(
    '/:id/bind',
    wrap(async (req, res) => {
      const input = parse(bindSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const [citizen, user] = await Promise.all([
        prisma.citizenRecord.findUnique({ where: { id: req.params.id } }),
        prisma.user.findUnique({ where: { id: input.userId } }),
      ]);
      if (!citizen) { res.status(404).json({ error: '找不到這筆國民檔案' }); return; }
      if (!user) { res.status(404).json({ error: '找不到這個官網帳號' }); return; }
      const conflict = await prisma.citizenRecord.findUnique({ where: { boundUserId: user.id } });
      if (conflict && conflict.id !== citizen.id) {
        res.status(409).json({ error: `這個帳號已綁定國民「${conflict.name}」，請先解除綁定` });
        return;
      }
      const item = await prisma.citizenRecord.update({
        where: { id: citizen.id },
        data: { boundUserId: user.id },
        include: WITH_RELATIONS,
      });
      await logAudit(prisma, req.user!.discordId, 'CitizenRecord.bind', 'CitizenRecord', citizen.id, { userId: user.id });
      res.json(stripTokens(item as CitizenRow));
    }),
  );

  router.delete(
    '/:id/bind',
    wrap(async (req, res) => {
      const prisma = getPrisma()!;
      const citizen = await prisma.citizenRecord.findUnique({ where: { id: req.params.id } });
      if (!citizen) { res.status(404).json({ error: '找不到這筆國民檔案' }); return; }
      const item = await prisma.citizenRecord.update({
        where: { id: citizen.id },
        data: { boundUserId: null },
        include: WITH_RELATIONS,
      });
      await logAudit(prisma, req.user!.discordId, 'CitizenRecord.unbind', 'CitizenRecord', citizen.id);
      res.json(stripTokens(item as CitizenRow));
    }),
  );

  /** Issue / reissue a passport: the current one is revoked (kept in
   *  history), a fresh random (or manually given) 9-digit number is issued. */
  router.post(
    '/:id/passport/reissue',
    wrap(async (req, res) => {
      const input = parse(passportSchema, req.body ?? {}, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const citizen = await prisma.citizenRecord.findUnique({ where: { id: req.params.id } });
      if (!citizen) { res.status(404).json({ error: '找不到這筆國民檔案' }); return; }
      let passportNo: string;
      if (input.passportNo) {
        passportNo = input.passportNo.trim();
        const err = await passportError(prisma, passportNo);
        if (err) { res.status(409).json({ error: err }); return; }
      } else {
        passportNo = await freshPassportNo(prisma);
      }
      const now = new Date();
      await prisma.$transaction([
        prisma.citizenPassport.updateMany({
          where: { citizenId: citizen.id, status: '有效' },
          data: { status: '已作廢', revokedAt: now },
        }),
        prisma.citizenPassport.create({ data: { citizenId: citizen.id, passportNo } }),
      ]);
      await logAudit(prisma, req.user!.discordId, 'CitizenPassport.reissue', 'CitizenRecord', citizen.id, { passportNo });
      const item = await prisma.citizenRecord.findUnique({
        where: { id: citizen.id },
        include: WITH_RELATIONS,
      });
      res.json(stripTokens(item as CitizenRow));
    }),
  );

  /** Manual valid/invalid toggle for the ID card. */
  router.patch(
    '/:id/id-card-status',
    wrap(async (req, res) => {
      const input = parse(docStatusSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const citizen = await prisma.citizenRecord.findUnique({ where: { id: req.params.id } });
      if (!citizen) { res.status(404).json({ error: '找不到這筆國民檔案' }); return; }
      if (!citizen.idCardNo) { res.status(400).json({ error: '此國民尚未有身分證號' }); return; }
      const item = await prisma.citizenRecord.update({
        where: { id: citizen.id },
        data: { idCardStatus: input.status },
        include: WITH_RELATIONS,
      });
      await logAudit(prisma, req.user!.discordId, 'CitizenRecord.id_card_status', 'CitizenRecord', citizen.id, { status: input.status });
      res.json(stripTokens(item as CitizenRow));
    }),
  );

  /** Manual valid/invalid toggle for a passport (current one by default).
   *  Restoring a revoked passport revokes any other active one, so a
   *  citizen never has two valid passports at once. */
  router.patch(
    '/:id/passport/status',
    wrap(async (req, res) => {
      const input = parse(docStatusSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const citizen = await prisma.citizenRecord.findUnique({ where: { id: req.params.id } });
      if (!citizen) { res.status(404).json({ error: '找不到這筆國民檔案' }); return; }
      const passport = input.passportId
        ? await prisma.citizenPassport.findFirst({ where: { id: input.passportId, citizenId: citizen.id } })
        : await prisma.citizenPassport.findFirst({
            where: { citizenId: citizen.id, status: '有效' },
            orderBy: { issuedAt: 'desc' },
          }) ?? await prisma.citizenPassport.findFirst({
            where: { citizenId: citizen.id },
            orderBy: { issuedAt: 'desc' },
          });
      if (!passport) { res.status(400).json({ error: '此國民尚未核發護照' }); return; }
      const now = new Date();
      if (input.status === '有效') {
        await prisma.$transaction([
          prisma.citizenPassport.updateMany({
            where: { citizenId: citizen.id, status: '有效', id: { not: passport.id } },
            data: { status: '已作廢', revokedAt: now },
          }),
          prisma.citizenPassport.update({
            where: { id: passport.id },
            data: { status: '有效', revokedAt: null },
          }),
        ]);
      } else {
        await prisma.citizenPassport.update({
          where: { id: passport.id },
          data: { status: '已作廢', revokedAt: passport.revokedAt ?? now },
        });
      }
      await logAudit(prisma, req.user!.discordId, 'CitizenPassport.status', 'CitizenRecord', citizen.id, { passportNo: passport.passportNo, status: input.status });
      const item = await prisma.citizenRecord.findUnique({ where: { id: citizen.id }, include: WITH_RELATIONS });
      res.json(stripTokens(item as CitizenRow));
    }),
  );

  /** QR anti-counterfeit token for ID card (?kind=id) or current passport
   *  (?kind=passport). Created lazily; rotate revokes old QRs. */
  async function barcodeTarget(req: AuthedRequest, res: Response) {
    const prisma = getPrisma()!;
    const kind = req.query.kind === 'passport' ? 'passport' : 'id';
    const citizen = await prisma.citizenRecord.findUnique({
      where: { id: req.params.id },
      include: { passports: { where: { status: '有效' }, orderBy: { issuedAt: 'desc' }, take: 1 } },
    });
    if (!citizen) { res.status(404).json({ error: '查無此國民' }); return null; }
    if (kind === 'id') {
      if (!citizen.idCardNo) { res.status(400).json({ error: '此國民尚未有身分證號' }); return null; }
      return { prisma, kind, citizen, number: citizen.idCardNo, token: citizen.idVerifyToken, passport: null };
    }
    const passport = citizen.passports[0];
    if (!passport) { res.status(400).json({ error: '此國民尚未核發護照' }); return null; }
    return { prisma, kind, citizen, number: passport.passportNo, token: passport.verifyToken, passport };
  }

  router.get(
    '/:id/barcode-token',
    wrap(async (req, res) => {
      const target = await barcodeTarget(req, res);
      if (!target) return;
      const token = target.token ?? randomBytes(12).toString('base64url');
      if (!target.token) {
        if (target.kind === 'id') {
          await target.prisma.citizenRecord.update({ where: { id: target.citizen.id }, data: { idVerifyToken: token } });
        } else {
          await target.prisma.citizenPassport.update({ where: { id: target.passport!.id }, data: { verifyToken: token } });
        }
      }
      res.json({ kind: target.kind, number: target.number, qrContent: `VDR1.${target.number}.${token}` });
    }),
  );

  router.post(
    '/:id/barcode-token/rotate',
    wrap(async (req, res) => {
      const target = await barcodeTarget(req, res);
      if (!target) return;
      const token = randomBytes(12).toString('base64url');
      if (target.kind === 'id') {
        await target.prisma.citizenRecord.update({ where: { id: target.citizen.id }, data: { idVerifyToken: token } });
      } else {
        await target.prisma.citizenPassport.update({ where: { id: target.passport!.id }, data: { verifyToken: token } });
      }
      await logAudit(target.prisma, req.user!.discordId, `CitizenRecord.${target.kind}_token_rotate`, 'CitizenRecord', target.citizen.id);
      res.json({ kind: target.kind, number: target.number, qrContent: `VDR1.${target.number}.${token}` });
    }),
  );

  return router;
}

/* ------------------------------------------------------------------ */
/* Public citizen-document verification: exact ID card / passport     */
/* number (masked), or QR scan with token for the full card.          */
/* ------------------------------------------------------------------ */

function maskName(name: string): string {
  const chars = [...name.trim()];
  if (chars.length === 0) return '**';
  return `${chars[0]}**`;
}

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
  number: z.string().trim().min(1, '請輸入證號').max(64),
  verifyToken: z.string().trim().max(200).optional(),
});

const BOUND_USER_FULL_SELECT = {
  discordId: true, discordName: true, username: true, globalName: true,
  discriminator: true, avatar: true, banner: true, locale: true,
  verified: true, mfaEnabled: true, premiumType: true, role: true,
  createdAt: true, lastLoginAt: true,
  _count: { select: { submissions: true } },
} as const;

export function createCitizenStatusRouter(): Router {
  const router = Router();

  router.post(
    '/citizen-status',
    wrap(async (req, res) => {
      if (lookupRateLimited(req)) {
        res.status(429).json({ error: '查詢次數過多，請稍後再試' });
        return;
      }
      const input = parse(lookupSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma()!;
      const raw = input.number.trim().toUpperCase().replace(/\s+/g, '');

      if (raw.startsWith('VDR-C')) {
        const idCardNo = normalizeIdCardNo(raw);
        const citizen = await prisma.citizenRecord.findUnique({
          where: { idCardNo },
          select: {
            name: true, discordHandle: true, discordId: true, nationality: true,
            note: true, idCardNo: true, idCardStatus: true, idVerifyToken: true, createdAt: true,
            boundUser: { select: BOUND_USER_FULL_SELECT },
            passports: { where: { status: '有效' }, orderBy: { issuedAt: 'desc' }, take: 1, select: { passportNo: true } },
          },
        });
        if (!citizen) { res.json({ found: false }); return; }
        const verified = Boolean(
          citizen.idCardStatus === '有效' &&
            input.verifyToken && citizen.idVerifyToken && input.verifyToken === citizen.idVerifyToken,
        );
        res.json({
          found: true,
          kind: 'id',
          status: citizen.idCardStatus,
          verified,
          tokenChecked: Boolean(input.verifyToken),
          name: maskName(citizen.name),
          nationality: citizen.nationality,
          ...(verified
            ? {
                fullName: citizen.name,
                discordHandle: citizen.discordHandle,
                discordId: citizen.discordId,
                note: citizen.note,
                idCardNo: citizen.idCardNo,
                passportNo: citizen.passports[0]?.passportNo ?? null,
                boundUser: citizen.boundUser,
              }
            : {}),
        });
        return;
      }

      if (PASSPORT_RE.test(raw)) {
        const passport = await prisma.citizenPassport.findUnique({
          where: { passportNo: raw },
          select: {
            passportNo: true, status: true, issuedAt: true, revokedAt: true, verifyToken: true,
            citizen: {
              select: {
                name: true, discordHandle: true, discordId: true, nationality: true,
                note: true, idCardNo: true,
                boundUser: { select: BOUND_USER_FULL_SELECT },
              },
            },
          },
        });
        if (!passport) { res.json({ found: false }); return; }
        const verified = Boolean(
          passport.status === '有效' &&
            input.verifyToken &&
            passport.verifyToken &&
            input.verifyToken === passport.verifyToken,
        );
        res.json({
          found: true,
          kind: 'passport',
          status: passport.status,
          verified,
          tokenChecked: Boolean(input.verifyToken),
          name: maskName(passport.citizen.name),
          nationality: passport.citizen.nationality,
          issuedAt: passport.issuedAt,
          revokedAt: passport.revokedAt,
          ...(verified
            ? {
                fullName: passport.citizen.name,
                discordHandle: passport.citizen.discordHandle,
                discordId: passport.citizen.discordId,
                note: passport.citizen.note,
                idCardNo: passport.citizen.idCardNo,
                passportNo: passport.passportNo,
                boundUser: passport.citizen.boundUser,
              }
            : {}),
        });
        return;
      }

      res.json({ found: false });
    }),
  );

  return router;
}
