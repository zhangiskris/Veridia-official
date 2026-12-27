import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { FormTemplate, PrismaClient } from '@prisma/client';
import { getPrisma } from './db';
import {
  logAudit,
  requireAuth,
  requirePermission,
  verifySessionUser,
  type AuthedRequest,
} from './auth';
import { submissionStatuses } from './defaults';
import { presignUrl, s3Config, uploadsConfigured } from './s3';

/** Phase 5 (form designer + public submission + presigned uploads) and
 *  Phase 6 (submissions admin + submitter query by token). */

function wrap(handler: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };
}

export const FIELD_TYPES = [
  'text', 'textarea', 'select', 'radio', 'checkbox', 'checkboxes',
  'email', 'date', 'files',
] as const;

const fieldSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[A-Za-z][A-Za-z0-9_]*$/, '欄位 key 須為英文開頭'),
  label: z.string().min(1).max(200),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  placeholder: z.string().max(300).optional(),
  helpText: z.string().max(500).optional(),
  maxFiles: z.number().int().min(1).max(10).optional(),
  options: z.array(z.string().min(1).max(200)).max(50).optional(),
});

export type FormFieldDef = z.infer<typeof fieldSchema>;

const optionalText = (max: number) =>
  z
    .union([z.string().max(max), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v?.trim() ? v : null));

const templateSchema = z.object({
  title: z.string().min(1).max(200),
  slug: z.string().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug 只能用小寫英文、數字與連字號'),
  english: optionalText(200),
  category: optionalText(100),
  description: optionalText(2000),
  intro: optionalText(5000),
  nameField: optionalText(100),
  discordField: optionalText(100),
  standalone: z.boolean().default(true),
  published: z.boolean().default(false),
  sortOrder: z.number().int().min(-9999).max(9999).default(0),
  fields: z.array(fieldSchema).max(60).default([]),
});

function validateFields(fields: FormFieldDef[]): string | null {
  const keys = new Set<string>();
  for (const field of fields) {
    if (keys.has(field.key)) return `欄位 key 重複：${field.key}`;
    keys.add(field.key);
    if (['select', 'radio', 'checkboxes'].includes(field.type) && !(field.options?.length)) {
      return `欄位「${field.label}」需要至少一個選項`;
    }
  }
  return null;
}

/** Templates created before Phase 5 may carry extra field types (url/number). */
function templateFields(template: FormTemplate): FormFieldDef[] {
  const raw = Array.isArray(template.fields) ? (template.fields as unknown[]) : [];
  const fields: FormFieldDef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    const type = FIELD_TYPES.includes(f.type as never) ? (f.type as FormFieldDef['type']) : 'text';
    fields.push({
      key: String(f.key ?? f.label ?? ''),
      label: String(f.label ?? f.key ?? ''),
      type,
      required: Boolean(f.required),
      placeholder: typeof f.placeholder === 'string' ? f.placeholder : undefined,
      helpText: typeof f.helpText === 'string' ? f.helpText : undefined,
      maxFiles:
        typeof f.maxFiles === 'number' && Number.isInteger(f.maxFiles)
          ? Math.min(10, Math.max(1, f.maxFiles))
          : undefined,
      options: Array.isArray(f.options) ? f.options.map(String) : undefined,
    });
  }
  return fields.filter((f) => f.key);
}

/* ------------------------- admin: form designer ------------------------- */

export function createAdminFormsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requirePermission('submissions'));
  const updateSchema = templateSchema.partial();

  router.get(
    '/',
    wrap(async (_req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const items = await prisma.formTemplate.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: { _count: { select: { submissions: true } } },
      });
      res.json(items);
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const parsed = templateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      const fieldError = validateFields(parsed.data.fields);
      if (fieldError) {
        res.status(400).json({ error: fieldError });
        return;
      }
      const prisma = getPrisma() as PrismaClient;
      try {
        const item = await prisma.formTemplate.create({ data: parsed.data });
        await logAudit(prisma, req.user!.discordId, 'FormTemplate.create', 'FormTemplate', item.id, { slug: item.slug });
        res.status(201).json(item);
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') {
          res.status(409).json({ error: 'slug 已被使用，請換一個' });
          return;
        }
        throw error;
      }
    }),
  );

  router.put(
    '/:id',
    wrap(async (req, res) => {
      const parsed = updateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      if (parsed.data.fields) {
        const fieldError = validateFields(parsed.data.fields);
        if (fieldError) {
          res.status(400).json({ error: fieldError });
          return;
        }
      }
      const prisma = getPrisma() as PrismaClient;
      const existing = await prisma.formTemplate.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      try {
        const item = await prisma.formTemplate.update({ where: { id: existing.id }, data: parsed.data });
        await logAudit(prisma, req.user!.discordId, 'FormTemplate.update', 'FormTemplate', item.id, { slug: item.slug });
        res.json(item);
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') {
          res.status(409).json({ error: 'slug 已被使用，請換一個' });
          return;
        }
        throw error;
      }
    }),
  );

  /**
   * Delete a form template. With submissions present this is a force
   * delete: the client must send { force: true, confirmTitle } where
   * confirmTitle exactly matches the form title, and all submissions are
   * deleted with the form in one transaction (schema also cascades).
   */
  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const existing = await prisma.formTemplate.findUnique({
        where: { id: req.params.id },
        include: { _count: { select: { submissions: true } } },
      });
      if (!existing) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      const submissionCount = existing._count.submissions;
      const body = (req.body ?? {}) as { force?: unknown; confirmTitle?: unknown };
      if (submissionCount > 0) {
        if (body.force !== true) {
          res.status(409).json({
            error: `此表單已有 ${submissionCount} 筆申請，強制刪除會一併刪除全部申請，無法復原`,
            submissionCount,
            requiresForce: true,
          });
          return;
        }
        if (body.confirmTitle !== existing.title) {
          res.status(400).json({ error: '確認文字與表單名稱不符，未刪除' });
          return;
        }
      }
      const deletedSubmissions = await prisma.$transaction(async (tx) => {
        const removed = await tx.formSubmission.deleteMany({
          where: { templateId: existing.id },
        });
        await tx.formTemplate.delete({ where: { id: existing.id } });
        return removed.count;
      });
      await logAudit(
        prisma,
        req.user!.discordId,
        submissionCount > 0 ? 'FormTemplate.forceDelete' : 'FormTemplate.delete',
        'FormTemplate',
        existing.id,
        { slug: existing.slug, title: existing.title, deletedSubmissions },
      );
      res.json({ ok: true, deletedSubmissions });
    }),
  );

  return router;
}

/* ------------------------- admin: submissions ------------------------- */

const submissionUpdateSchema = z.object({
  status: z.enum(submissionStatuses).optional(),
  adminNote: z.union([z.string().max(5000), z.null()]).optional(),
});

export const REJECTED_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export function rejectedReapplyAt(rejectedAt: Date | null | undefined): Date | null {
  return rejectedAt ? new Date(rejectedAt.getTime() + REJECTED_COOLDOWN_MS) : null;
}

function formatTaipeiDateTime(date: Date): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date);
}

/** Lazy cleanup (Render free tier sleeps, so no cron dependency): rejected
 *  submissions are hard-deleted once their 7-day cooldown has passed,
 *  freeing the one-per-account slot for a fresh application. */
async function cleanupExpiredRejected(
  prisma: PrismaClient,
  where: Record<string, unknown> = {},
): Promise<number> {
  const cutoff = new Date(Date.now() - REJECTED_COOLDOWN_MS);
  const result = await prisma.formSubmission.deleteMany({
    where: { ...where, status: '已駁回', rejectedAt: { lte: cutoff } },
  });
  return result.count;
}

function adminSubmissionView<T extends { queryTokenHash?: string | null; rejectedAt: Date | null }>(item: T) {
  const { queryTokenHash: _omit, ...rest } = item;
  return { ...rest, reapplyAt: rejectedReapplyAt(item.rejectedAt) };
}

export function createAdminSubmissionsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requirePermission('submissions'));

  router.get(
    '/',
    wrap(async (req, res) => {
      const prisma = getPrisma() as PrismaClient;
      await cleanupExpiredRejected(prisma);
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const formSlug = typeof req.query.formSlug === 'string' ? req.query.formSlug : undefined;
      const items = await prisma.formSubmission.findMany({
        where: {
          ...(status && (submissionStatuses as readonly string[]).includes(status) ? { status } : {}),
          ...(formSlug ? { formSlug } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
        include: { template: { select: { title: true, slug: true, fields: true } } },
      });
      res.json(items.map((item) => adminSubmissionView(item)));
    }),
  );

  router.get(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma() as PrismaClient;
      await cleanupExpiredRejected(prisma, { id: req.params.id });
      const item = await prisma.formSubmission.findUnique({
        where: { id: req.params.id },
        include: { template: { select: { title: true, slug: true, fields: true } } },
      });
      if (!item) {
        res.status(404).json({ error: 'submission not found' });
        return;
      }
      res.json(adminSubmissionView(item));
    }),
  );

  router.put(
    '/:id',
    wrap(async (req, res) => {
      const parsed = submissionUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      const prisma = getPrisma() as PrismaClient;
      await cleanupExpiredRejected(prisma, { id: req.params.id });
      const existing = await prisma.formSubmission.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'submission not found' });
        return;
      }
      const nextStatus = parsed.data.status ?? existing.status;
      const rejectedAt =
        nextStatus === '已駁回'
          ? existing.status === '已駁回' && existing.rejectedAt
            ? existing.rejectedAt
            : new Date()
          : null;
      const item = await prisma.formSubmission.update({
        where: { id: existing.id },
        data: { ...parsed.data, rejectedAt },
      });
      await logAudit(prisma, req.user!.discordId, 'FormSubmission.update', 'FormSubmission', item.id, {
        from: existing.status, to: item.status,
      });
      res.json(adminSubmissionView(item));
    }),
  );

  /** Hard-delete a submission; frees the applicant to apply again at once. */
  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma() as PrismaClient;
      await cleanupExpiredRejected(prisma, { id: req.params.id });
      const existing = await prisma.formSubmission.findUnique({
        where: { id: req.params.id },
        include: { template: { select: { title: true, slug: true } } },
      });
      if (!existing) {
        res.status(404).json({ error: 'submission not found' });
        return;
      }
      await prisma.formSubmission.delete({ where: { id: existing.id } });
      await logAudit(prisma, req.user!.discordId, 'FormSubmission.delete', 'FormSubmission', existing.id, {
        formSlug: existing.formSlug,
        formTitle: existing.template.title,
        applicantName: existing.applicantName,
        discordHandle: existing.discordHandle,
        status: existing.status,
      });
      res.json({ ok: true });
    }),
  );

  /** Presigned GET (300s) for an uploaded file referenced by a submission. */
  router.post(
    '/:id/files/download-url',
    wrap(async (req, res) => {
      const parsed = z.object({ key: z.string().min(1).max(500) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid key' });
        return;
      }
      const config = s3Config();
      if (!config) {
        res.status(503).json({ error: '檔案儲存尚未設定（S3 環境變數未設定），無法下載附件' });
        return;
      }
      const prisma = getPrisma() as PrismaClient;
      const item = await prisma.formSubmission.findUnique({ where: { id: req.params.id } });
      if (!item) {
        res.status(404).json({ error: 'submission not found' });
        return;
      }
      const answers = (item.answers ?? {}) as Record<string, unknown>;
      let fileName: string | undefined;
      let found = false;
      for (const value of Object.values(answers)) {
        if (!Array.isArray(value)) continue;
        for (const entry of value) {
          if (entry && typeof entry === 'object' && (entry as { key?: string }).key === parsed.data.key) {
            found = true;
            fileName = (entry as { name?: string }).name;
          }
        }
      }
      if (!found) {
        res.status(404).json({ error: 'file not part of this submission' });
        return;
      }
      const url = presignUrl(config, {
        method: 'GET', key: parsed.data.key, expiresInSeconds: 300, downloadName: fileName,
      });
      res.json({ url, expiresInSeconds: 300 });
    }),
  );

  return router;
}

/* ------------------------- public: submit / query / upload ------------------------- */

// Simple per-IP rate limit for public write endpoints.
const hits = new Map<string, number[]>();
function rateLimited(req: Request, limit: number, windowMs: number): boolean {
  const ip = req.ip ?? 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > limit;
}

const fileAnswerSchema = z.object({
  key: z.string().min(1).max(500).optional(),
  name: z.string().min(1).max(300),
  size: z.number().int().min(0).max(50 * 1024 * 1024).optional(),
  contentType: z.string().max(200).optional(),
  dataUrl: z.string().max(2_900_000).regex(/^data:image\/(png|jpeg|jpg|webp|gif);base64,/).optional(),
}).refine((f) => Boolean(f.key) || Boolean(f.dataUrl), { message: 'missing file data' });

const submitSchema = z.object({
  applicantName: z.string().min(1).max(200),
  discordHandle: z.string().min(1).max(200),
  answers: z.record(z.unknown()).default({}),
});

function validateAnswers(
  fields: FormFieldDef[],
  answers: Record<string, unknown>,
): { error: string } | { cleaned: Record<string, unknown> } {
  const cleaned: Record<string, unknown> = {};
  for (const field of fields) {
    const value = answers[field.key];
    const empty =
      value === undefined || value === null || value === '' ||
      (Array.isArray(value) && value.length === 0) ||
      (field.type === 'checkbox' && value !== true);
    if (empty) {
      if (field.required) return { error: `「${field.label}」為必填` };
      continue;
    }
    switch (field.type) {
      case 'checkbox':
        cleaned[field.key] = true;
        break;
      case 'checkboxes': {
        if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
          return { error: `「${field.label}」格式錯誤` };
        }
        if (field.options && value.some((v) => !field.options!.includes(v as string))) {
          return { error: `「${field.label}」包含無效選項` };
        }
        cleaned[field.key] = value;
        break;
      }
      case 'select':
      case 'radio': {
        if (typeof value !== 'string') return { error: `「${field.label}」格式錯誤` };
        if (field.options && !field.options.includes(value)) {
          return { error: `「${field.label}」包含無效選項` };
        }
        cleaned[field.key] = value;
        break;
      }
      case 'email': {
        if (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          return { error: `「${field.label}」不是有效的 Email` };
        }
        cleaned[field.key] = value;
        break;
      }
      case 'date': {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return { error: `「${field.label}」不是有效的日期` };
        }
        cleaned[field.key] = value;
        break;
      }
      case 'files': {
        const maxFiles = field.maxFiles ?? 10;
        const parsed = z.array(fileAnswerSchema).max(maxFiles).safeParse(value);
        if (!parsed.success) {
          return {
            error: Array.isArray(value) && value.length > maxFiles
              ? `「${field.label}」最多只能上傳 ${maxFiles} 張`
              : `「${field.label}」附件格式錯誤`,
          };
        }
        if (parsed.data.some((f) => f.key && !f.key.startsWith('uploads/'))) {
          return { error: `「${field.label}」附件無效` };
        }
        cleaned[field.key] = parsed.data;
        break;
      }
      default: {
        if (typeof value !== 'string') return { error: `「${field.label}」格式錯誤` };
        if (value.length > 10000) return { error: `「${field.label}」內容過長` };
        cleaned[field.key] = value;
      }
    }
  }
  return { cleaned };
}

export function hashQueryToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Submissions the owner may still edit. Once approved/rejected the record
 *  is read-only so an approved application cannot be silently changed. */
export const EDITABLE_STATUSES = ['待審核', '審核中'] as const;

function ownSubmissionView(item: {
  id: string; status: string; applicantName: string; discordHandle: string;
  answers: unknown; adminNote: string | null; rejectedAt: Date | null;
  createdAt: Date; updatedAt: Date;
}) {
  return {
    id: item.id,
    status: item.status,
    editable: (EDITABLE_STATUSES as readonly string[]).includes(item.status),
    applicantName: item.applicantName,
    discordHandle: item.discordHandle,
    answers: item.answers ?? {},
    adminNote: item.adminNote,
    rejectedAt: item.rejectedAt,
    reapplyAt: item.status === '已駁回' ? rejectedReapplyAt(item.rejectedAt) : null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function createPublicFormsRouter(): Router {
  const router = Router();

  router.get('/uploads/status', (_req, res) => {
    res.json({ configured: uploadsConfigured() });
  });

  /** Presigned PUT (300s) for a files field of a published form. */
  router.post(
    '/uploads/presign',
    wrap(async (req, res) => {
      const sessionUser = await verifySessionUser(req);
      if (!sessionUser) {
        res.status(401).json({ error: '請先登入 Discord 帳號再填寫表單' });
        return;
      }
      if (rateLimited(req, 30, 10 * 60 * 1000)) {
        res.status(429).json({ error: '請求過於頻繁，請稍後再試' });
        return;
      }
      const parsed = z
        .object({
          formSlug: z.string().min(1).max(100),
          fieldKey: z.string().min(1).max(60),
          fileName: z.string().min(1).max(300),
          contentType: z.string().max(200).optional(),
          size: z.number().int().min(1).max(20 * 1024 * 1024),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      const config = s3Config();
      if (!config) {
        res.status(503).json({ error: '檔案上傳尚未開放（S3 儲存未設定），請先透過 Discord 客服繳交附件' });
        return;
      }
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      const template = await prisma.formTemplate.findFirst({
        where: { slug: parsed.data.formSlug, published: true },
      });
      if (!template) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      const field = templateFields(template).find(
        (f) => f.key === parsed.data.fieldKey && f.type === 'files',
      );
      if (!field) {
        res.status(400).json({ error: '此表單沒有這個附件欄位' });
        return;
      }
      const safeName = parsed.data.fileName.replace(/[^\w.\-]+/g, '_').slice(-100);
      const key = `uploads/${template.slug}/${crypto.randomUUID()}-${safeName}`;
      const url = presignUrl(config, {
        method: 'PUT', key, expiresInSeconds: 300, contentType: parsed.data.contentType,
      });
      res.json({ url, key, expiresInSeconds: 300 });
    }),
  );

  router.post(
    '/forms/:slug/submissions',
    wrap(async (req, res) => {
      const sessionUser = await verifySessionUser(req);
      if (!sessionUser) {
        res.status(401).json({ error: '請先登入 Discord 帳號再填寫表單' });
        return;
      }
      if (rateLimited(req, 10, 10 * 60 * 1000)) {
        res.status(429).json({ error: '送出過於頻繁，請稍後再試' });
        return;
      }
      const parsed = submitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      const template = await prisma.formTemplate.findFirst({
        where: { slug: req.params.slug, published: true },
      });
      if (!template) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      await cleanupExpiredRejected(prisma as PrismaClient, {
        templateId: template.id, submitterUserId: sessionUser.id,
      });
      const existing = await prisma.formSubmission.findFirst({
        where: { templateId: template.id, submitterUserId: sessionUser.id },
      });
      if (existing) {
        if (existing.status === '已駁回') {
          const reapplyAt = rejectedReapplyAt(existing.rejectedAt);
          res.status(409).json({
            error: reapplyAt
              ? `此申請已駁回，冷卻期間無法重新申請；可於 ${formatTaipeiDateTime(reapplyAt)}（台北時間）後再次申請`
              : '此申請已駁回，冷卻期間無法重新申請',
            code: 'rejected_cooldown',
            submissionId: existing.id,
            status: existing.status,
            rejectedAt: existing.rejectedAt,
            reapplyAt,
          });
          return;
        }
        res.status(409).json({
          error: '你已送出過這份表單，一個帳號只能填一次；如需更改請使用編輯功能',
          code: 'already_submitted',
          submissionId: existing.id,
          status: existing.status,
        });
        return;
      }
      const result = validateAnswers(templateFields(template), parsed.data.answers);
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      const queryToken = crypto.randomBytes(24).toString('base64url');
      try {
        const submission = await prisma.formSubmission.create({
          data: {
            templateId: template.id,
            formType: template.category,
            formSlug: template.slug,
            applicantName: parsed.data.applicantName.trim(),
            discordHandle: parsed.data.discordHandle.trim(),
            answers: result.cleaned as object,
            status: '待審核',
            queryTokenHash: hashQueryToken(queryToken),
            submitterUserId: sessionUser.id,
          },
        });
        res.status(201).json({
          id: submission.id,
          status: submission.status,
          formSlug: submission.formSlug,
          createdAt: submission.createdAt,
          queryToken,
        });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') {
          res.status(409).json({
            error: '你已送出過這份表單，一個帳號只能填一次；如需更改請使用編輯功能',
            code: 'already_submitted',
          });
          return;
        }
        throw error;
      }
    }),
  );

  /** All of the signed-in user's own submissions (status overview). */
  router.get(
    '/my-submissions',
    wrap(async (req, res) => {
      const sessionUser = await verifySessionUser(req);
      if (!sessionUser) {
        res.status(401).json({ error: '請先登入 Discord 帳號' });
        return;
      }
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      await cleanupExpiredRejected(prisma as PrismaClient, {
        submitterUserId: sessionUser.id,
      });
      const items = await prisma.formSubmission.findMany({
        where: { submitterUserId: sessionUser.id },
        orderBy: { updatedAt: 'desc' },
        include: { template: { select: { title: true, slug: true } } },
      });
      res.json({
        submissions: items.map((item) => ({
          id: item.id,
          formTitle: item.template?.title ?? item.formSlug,
          formSlug: item.template?.slug ?? item.formSlug,
          status: item.status,
          editable: (EDITABLE_STATUSES as readonly string[]).includes(item.status),
          rejectedAt: item.rejectedAt,
          reapplyAt: item.status === '已駁回' ? rejectedReapplyAt(item.rejectedAt) : null,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        })),
      });
    }),
  );

  /** Own submission for a form (null when not submitted yet). */
  router.get(
    '/forms/:slug/my-submission',
    wrap(async (req, res) => {
      const sessionUser = await verifySessionUser(req);
      if (!sessionUser) {
        res.status(401).json({ error: '請先登入 Discord 帳號再填寫表單' });
        return;
      }
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      const template = await prisma.formTemplate.findFirst({
        where: { slug: req.params.slug, published: true },
      });
      if (!template) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      await cleanupExpiredRejected(prisma as PrismaClient, {
        templateId: template.id, submitterUserId: sessionUser.id,
      });
      const item = await prisma.formSubmission.findFirst({
        where: { templateId: template.id, submitterUserId: sessionUser.id },
      });
      res.json({ submission: item ? ownSubmissionView(item) : null });
    }),
  );

  /** Edit own submission in place; locked once approved/rejected. */
  router.put(
    '/forms/:slug/my-submission',
    wrap(async (req, res) => {
      const sessionUser = await verifySessionUser(req);
      if (!sessionUser) {
        res.status(401).json({ error: '請先登入 Discord 帳號再填寫表單' });
        return;
      }
      if (rateLimited(req, 10, 10 * 60 * 1000)) {
        res.status(429).json({ error: '送出過於頻繁，請稍後再試' });
        return;
      }
      const parsed = submitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      const template = await prisma.formTemplate.findFirst({
        where: { slug: req.params.slug, published: true },
      });
      if (!template) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      await cleanupExpiredRejected(prisma as PrismaClient, {
        templateId: template.id, submitterUserId: sessionUser.id,
      });
      const existing = await prisma.formSubmission.findFirst({
        where: { templateId: template.id, submitterUserId: sessionUser.id },
      });
      if (!existing) {
        res.status(404).json({ error: '尚未送出這份表單' });
        return;
      }
      if (!(EDITABLE_STATUSES as readonly string[]).includes(existing.status)) {
        res.status(409).json({
          error: `此申請已${existing.status}，無法再編輯；如需更改請聯繫客服`,
          code: 'submission_locked',
          status: existing.status,
        });
        return;
      }
      const result = validateAnswers(templateFields(template), parsed.data.answers);
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      const item = await prisma.formSubmission.update({
        where: { id: existing.id },
        data: {
          applicantName: parsed.data.applicantName.trim(),
          discordHandle: parsed.data.discordHandle.trim(),
          answers: result.cleaned as object,
          // Edited content needs a fresh look from reviewers.
          status: '待審核',
          rejectedAt: null,
        },
      });
      res.json({ submission: ownSubmissionView(item) });
    }),
  );

  /** Submitter checks own application: id + query token, or logged-in owner. */
  router.get(
    '/submissions/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma();
      if (!prisma) {
        res.status(503).json({ error: 'database not configured' });
        return;
      }
      await cleanupExpiredRejected(prisma as PrismaClient, { id: req.params.id });
      const item = await prisma.formSubmission.findUnique({
        where: { id: req.params.id },
        include: { template: { select: { title: true, slug: true } } },
      });
      if (!item) {
        res.status(404).json({ error: 'submission not found' });
        return;
      }
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const tokenOk =
        Boolean(item.queryTokenHash) &&
        token.length > 0 &&
        crypto.timingSafeEqual(
          Buffer.from(hashQueryToken(token)),
          Buffer.from(item.queryTokenHash as string),
        );
      const sessionUser = tokenOk ? null : await verifySessionUser(req);
      const ownerOk = Boolean(sessionUser && item.submitterUserId === sessionUser.id);
      if (!tokenOk && !ownerOk) {
        res.status(403).json({ error: '查詢碼不正確' });
        return;
      }
      res.json({
        id: item.id,
        formTitle: item.template.title,
        formSlug: item.formSlug,
        applicantName: item.applicantName,
        status: item.status,
        adminNote: item.adminNote,
        rejectedAt: item.rejectedAt,
        reapplyAt: item.status === '已駁回' ? rejectedReapplyAt(item.rejectedAt) : null,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      });
    }),
  );

  return router;
}
