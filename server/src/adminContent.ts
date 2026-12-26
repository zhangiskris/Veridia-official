import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import { getPrisma } from './db';
import {
  hasPermission,
  logAudit,
  requireAuth,
  requirePermission,
  type AuthedRequest,
  type Permission,
} from './auth';
import { symbolCategories } from './defaults';

/** Phase 4: admin CRUD for symbols / wiki / allies / pages / settings,
 *  plus the read-only members & permissions view (Phase 6 bootstrap help). */

function wrap(handler: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };
}

const optionalText = (max: number) =>
  z
    .union([z.string().max(max), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v?.trim() ? v : null));

/** Optional external URL: blank -> null, otherwise http/https only. */
const optionalUrl = (max: number) =>
  z
    .union([z.string().max(max), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v?.trim() ? v.trim() : null))
    .refine(
      (v) => {
        if (v === undefined || v === null) return true;
        try {
          const url = new URL(v);
          return url.protocol === 'http:' || url.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: '資料網址必須是 http:// 或 https:// 開頭的完整網址' },
    );

const slugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug 只能用小寫英文、數字與連字號');

interface CrudConfig<TCreate extends z.ZodTypeAny> {
  permission: Permission;
  targetType: string;
  createSchema: TCreate;
  /** Prisma delegate accessor, e.g. (p) => p.nationalSymbol */
  delegate: (prisma: PrismaClient) => {
    findMany: (args: unknown) => Promise<unknown[]>;
    findUnique: (args: unknown) => Promise<unknown>;
    create: (args: unknown) => Promise<{ id: string }>;
    update: (args: unknown) => Promise<unknown>;
    delete: (args: unknown) => Promise<unknown>;
  };
  orderBy: unknown;
  /** Convert validated input into Prisma data (dates etc.). */
  toData?: (input: Record<string, unknown>) => Record<string, unknown>;
}

function crudRouter<TCreate extends z.ZodTypeAny>(config: CrudConfig<TCreate>): Router {
  const router = Router();
  router.use(requireAuth, requirePermission(config.permission));
  const updateSchema = (config.createSchema as unknown as z.ZodObject<z.ZodRawShape>).partial();

  const parse = (schema: z.ZodTypeAny, body: unknown, res: Response) => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({
        error: (parsed.error as z.ZodError).issues[0]?.message ?? 'invalid body',
      });
      return null;
    }
    return parsed.data as Record<string, unknown>;
  };
  const toData = config.toData ?? ((input) => input);

  router.get(
    '/',
    wrap(async (_req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const items = await config.delegate(prisma).findMany({ orderBy: config.orderBy });
      res.json(items);
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const input = parse(config.createSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma() as PrismaClient;
      try {
        const item = await config.delegate(prisma).create({ data: toData(input) });
        await logAudit(prisma, req.user!.discordId, `${config.targetType}.create`, config.targetType, item.id);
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
      const input = parse(updateSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma() as PrismaClient;
      const existing = await config.delegate(prisma).findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      try {
        const item = await config.delegate(prisma).update({
          where: { id: req.params.id },
          data: toData(input),
        });
        await logAudit(prisma, req.user!.discordId, `${config.targetType}.update`, config.targetType, req.params.id);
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

  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const existing = await config.delegate(prisma).findUnique({ where: { id: req.params.id } });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      await config.delegate(prisma).delete({ where: { id: req.params.id } });
      await logAudit(prisma, req.user!.discordId, `${config.targetType}.delete`, config.targetType, req.params.id);
      res.json({ ok: true });
    }),
  );

  return router;
}

const symbolSchema = z.object({
  name: z.string().min(1).max(200),
  category: z.enum(symbolCategories).default('其他'),
  imageUrl: z.string().min(1).max(2_000_000),
  description: optionalText(2000),
  meaning: optionalText(5000),
  sortOrder: z.number().int().min(-9999).max(9999).default(0),
});

const wikiSchema = z.object({
  title: z.string().min(1).max(200),
  category: z.string().min(1).max(100),
  subtitle: optionalText(200),
  establishedDate: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()])
    .optional(),
  summary: optionalText(2000),
  // Content may be blank for URL-only entries (card click jumps to sourceUrl).
  content: z
    .union([z.string().max(50000), z.null()])
    .optional()
    .transform((v) => v ?? ''),
  sortOrder: z.number().int().min(-9999).max(9999).default(0),
  sourceUrl: optionalUrl(2000),
});

const allySchema = z.object({
  countryName: z.string().min(1).max(200),
  visaStatus: z.string().min(1).max(200),
  // Flag thumbnail stored in DB as data URL. Raster only (no SVG: stored
  // markup would be an XSS vector); the admin UI rasterizes uploads to PNG
  // capped at 512px wide, so 500k chars is generous headroom.
  flagImage: z
    .union([
      z
        .string()
        .max(500_000)
        .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
      z.null(),
    ])
    .optional(),
  // null / omitted = blank in admin UI -> placed at the bottom.
  sortOrder: z.union([z.number().int().min(-9999).max(9999), z.null()]).optional(),
});

const pageBlockSchema = z.object({
  type: z.enum(['text', 'file', 'link']),
  heading: z.string().max(300).optional(),
  text: z.string().max(20000).optional(),
  label: z.string().max(300).optional(),
  url: z.string().max(2000).optional(),
  fileName: z.string().max(300).optional(),
  description: z.string().max(1000).optional(),
});

const pageSchema = z.object({
  title: z.string().min(1).max(200),
  slug: slugSchema,
  subtitle: optionalText(300),
  published: z.boolean().default(false),
  showInNav: z.boolean().default(false),
  sortOrder: z.number().int().min(-9999).max(9999).default(0),
  blocks: z.array(pageBlockSchema).max(100).default([]),
});

export function createAdminSymbolsRouter(): Router {
  return crudRouter({
    permission: 'symbols',
    targetType: 'NationalSymbol',
    createSchema: symbolSchema,
    delegate: (p) => p.nationalSymbol as never,
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
}

export function createAdminWikiRouter(): Router {
  return crudRouter({
    permission: 'wiki',
    targetType: 'WikiEntry',
    createSchema: wikiSchema,
    delegate: (p) => p.wikiEntry as never,
    orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    toData: (input) => ({
      ...input,
      establishedDate:
        input.establishedDate === undefined
          ? undefined
          : input.establishedDate === null
            ? null
            : new Date(`${input.establishedDate as string}T00:00:00Z`),
    }),
  });
}

/**
 * Allies have custom sort-order rules (user-specified 2026-12-26):
 * - create with blank sort -> bottom (max + 1)
 * - create with a taken sort B -> new ally takes B, previous holder -> bottom
 * - edit sort A -> B where B is taken -> the two allies swap sort values
 * - edit with sort cleared -> bottom; edit to a free value -> set directly
 */
export function createAdminAlliesRouter(): Router {
  const router = Router();
  router.use(requireAuth, requirePermission('diplomacy'));
  const updateSchema = allySchema.partial();

  const parse = (schema: z.ZodTypeAny, body: unknown, res: Response) => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({
        error: (parsed.error as z.ZodError).issues[0]?.message ?? 'invalid body',
      });
      return null;
    }
    return parsed.data as z.infer<typeof allySchema>;
  };

  router.get(
    '/',
    wrap(async (_req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const items = await prisma.diplomaticRelation.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      res.json(items);
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const input = parse(allySchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma() as PrismaClient;
      const item = await prisma.$transaction(async (tx) => {
        const agg = await tx.diplomaticRelation.aggregate({ _max: { sortOrder: true } });
        const bottom = (agg._max.sortOrder ?? 0) + 1;
        let sortOrder = bottom;
        if (input.sortOrder !== null && input.sortOrder !== undefined) {
          sortOrder = input.sortOrder;
          const holder = await tx.diplomaticRelation.findFirst({
            where: { sortOrder },
          });
          if (holder) {
            await tx.diplomaticRelation.update({
              where: { id: holder.id },
              data: { sortOrder: bottom },
            });
          }
        }
        return tx.diplomaticRelation.create({
          data: {
            countryName: input.countryName,
            visaStatus: input.visaStatus,
            flagImage: input.flagImage ?? null,
            sortOrder,
          },
        });
      });
      await logAudit(prisma, req.user!.discordId, 'DiplomaticRelation.create', 'DiplomaticRelation', item.id, {
        sortOrder: item.sortOrder,
      });
      res.status(201).json(item);
    }),
  );

  router.put(
    '/:id',
    wrap(async (req, res) => {
      const input = parse(updateSchema, req.body, res);
      if (!input) return;
      const prisma = getPrisma() as PrismaClient;
      const existing = await prisma.diplomaticRelation.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      const { sortOrder: requested, ...rest } = input;
      const item = await prisma.$transaction(async (tx) => {
        let sortOrder: number | undefined;
        if (requested === null) {
          const agg = await tx.diplomaticRelation.aggregate({ _max: { sortOrder: true } });
          const max = agg._max.sortOrder ?? existing.sortOrder;
          sortOrder = existing.sortOrder >= max ? existing.sortOrder : max + 1;
        } else if (requested !== undefined && requested !== existing.sortOrder) {
          const holder = await tx.diplomaticRelation.findFirst({
            where: { sortOrder: requested, id: { not: existing.id } },
          });
          if (holder) {
            await tx.diplomaticRelation.update({
              where: { id: holder.id },
              data: { sortOrder: existing.sortOrder },
            });
          }
          sortOrder = requested;
        }
        return tx.diplomaticRelation.update({
          where: { id: existing.id },
          data: { ...rest, ...(sortOrder === undefined ? {} : { sortOrder }) },
        });
      });
      await logAudit(prisma, req.user!.discordId, 'DiplomaticRelation.update', 'DiplomaticRelation', existing.id, {
        sortFrom: existing.sortOrder,
        sortTo: item.sortOrder,
      });
      res.json(item);
    }),
  );

  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const existing = await prisma.diplomaticRelation.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) {
        res.status(404).json({ error: 'not found' });
        return;
      }
      await prisma.diplomaticRelation.delete({ where: { id: req.params.id } });
      await logAudit(prisma, req.user!.discordId, 'DiplomaticRelation.delete', 'DiplomaticRelation', req.params.id);
      res.json({ ok: true });
    }),
  );

  return router;
}

export function createAdminPagesRouter(): Router {
  return crudRouter({
    permission: 'pages',
    targetType: 'CustomPage',
    createSchema: pageSchema,
    delegate: (p) => p.customPage as never,
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
}

const settingsSchema = z.object({
  nationName: z.string().min(1).max(200).optional(),
  motto: z.string().max(500).optional(),
  intro: z.string().max(5000).optional(),
  foundedDate: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()])
    .optional(),
  discordInviteUrl: optionalText(2000),
  wikiUrl: optionalText(2000),
  discordChannelId: optionalText(50),
  discordSupportUrl: optionalText(2000),
  anthemTitle: optionalText(200),
  anthemAltTitle: optionalText(200),
  anthemUrl: optionalUrl(2000),
});

export function createAdminSettingsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requirePermission('settings'));

  router.get(
    '/',
    wrap(async (_req, res) => {
      const prisma = getPrisma() as PrismaClient;
      const config = await prisma.siteConfig.findUnique({ where: { id: 1 } });
      if (!config) {
        res.status(404).json({ error: 'site config not seeded yet' });
        return;
      }
      res.json(config);
    }),
  );

  router.put(
    '/',
    wrap(async (req, res) => {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
        return;
      }
      const prisma = getPrisma() as PrismaClient;
      const { foundedDate, ...rest } = parsed.data;
      const data = {
        ...rest,
        foundedDate:
          foundedDate === undefined
            ? undefined
            : foundedDate === null
              ? null
              : new Date(`${foundedDate}T00:00:00Z`),
      };
      const config = await prisma.siteConfig.upsert({
        where: { id: 1 },
        update: data,
        create: {
          id: 1,
          nationName: data.nationName ?? '虛境民主共和國',
          motto: data.motto ?? '',
          intro: data.intro ?? '',
          foundedDate: data.foundedDate ?? null,
          discordInviteUrl: data.discordInviteUrl ?? null,
          wikiUrl: data.wikiUrl ?? null,
          discordChannelId: data.discordChannelId ?? null,
          discordSupportUrl: data.discordSupportUrl ?? null,
          anthemTitle: data.anthemTitle ?? null,
          anthemAltTitle: data.anthemAltTitle ?? null,
          anthemUrl: data.anthemUrl ?? null,
        },
      });
      await logAudit(prisma, req.user!.discordId, 'SiteConfig.update', 'SiteConfig', '1', {
        fields: Object.keys(parsed.data),
      });
      res.json(config);
    }),
  );

  return router;
}

/**
 * Members & permissions: read-only lists for `members` (or `settings`)
 * permission; assigning/removing role=admin requires `settings`.
 */
export function createAdminMembersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    wrap(async (req, res) => {
      if (!hasPermission(req.permissions, 'members') && !hasPermission(req.permissions, 'settings')) {
        res.status(403).json({ error: 'missing permission: members' });
        return;
      }
      const prisma = getPrisma() as PrismaClient;
      const [users, members, roles] = await Promise.all([
        prisma.user.findMany({
          orderBy: { createdAt: 'asc' },
          select: {
            id: true, discordId: true, discordName: true,
            avatar: true, email: true, role: true, createdAt: true,
          },
        }),
        prisma.discordMember.findMany({ orderBy: { createdAt: 'asc' } }),
        prisma.discordRole.findMany({ orderBy: { createdAt: 'asc' } }),
      ]);
      res.json({ users, members, roles });
    }),
  );

  router.put(
    '/users/:id/role',
    requirePermission('settings'),
    wrap(async (req, res) => {
      const parsed = z.object({ role: z.enum(['admin', 'user']) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'role must be admin or user' });
        return;
      }
      const prisma = getPrisma() as PrismaClient;
      const target = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!target) {
        res.status(404).json({ error: 'user not found' });
        return;
      }
      if (target.id === req.user!.id && parsed.data.role !== 'admin') {
        res.status(400).json({ error: '不能移除自己的管理員權限' });
        return;
      }
      const user = await prisma.user.update({
        where: { id: target.id },
        data: { role: parsed.data.role },
        select: { id: true, discordId: true, discordName: true, role: true },
      });
      await logAudit(prisma, req.user!.discordId, 'User.role', 'User', target.id, {
        discordId: target.discordId, from: target.role, to: parsed.data.role,
      });
      res.json({ user });
    }),
  );

  return router;
}
