import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import type { Announcement, PrismaClient } from '@prisma/client';
import { getPrisma } from './db';
import { logAudit, requireAuth, requirePermission, type AuthedRequest } from './auth';
import { deleteAnnouncementMessage, DiscordError, publishAnnouncement } from './discord';

const CATEGORIES = ['公告', '政策', '活動', '外交', '建交', '其他'] as const;

const attachmentSchema = z.object({
  name: z.string().min(1).max(200),
  // http(s) 連結，或上傳圖片的 data URI（前端已壓縮，約 2MB 上限）
  url: z.string().max(2_900_000).refine(
    (v) => /^https?:\/\//.test(v) || /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(v),
    '附件需為 http(s) 連結或上傳圖片',
  ),
});

const createSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(20000),
  category: z.enum(CATEGORIES).default('公告'),
  pinned: z.boolean().default(false),
  isUrgent: z.boolean().default(false),
  publisher: z.string().min(1).max(100),
  publishingUnit: z.string().min(1).max(100),
  announcingUnit: z.string().min(1).max(100),
  attachments: z.array(attachmentSchema).max(5).default([]),
  discordText: z.string().min(1).max(2000).nullable().optional(),
  publishTarget: z.enum(['site', 'discord', 'both']).default('site'),
});

const updateSchema = createSchema.partial().omit({ publishTarget: true });

function wrap(
  handler: (req: AuthedRequest, res: Response) => Promise<void>,
) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };
}

async function nextDocumentNo(prisma: PrismaClient): Promise<string> {
  // 文號格式：虛外字第 YYYYMMDD-N 號（台北日期＋當日第 N 則）
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date()).replace(/-/g, '');
  const rows = await prisma.announcement.findMany({ select: { documentNo: true } });
  let max = 0;
  for (const row of rows) {
    const match = row.documentNo.match(new RegExp(`虛外字第\\s*${today}-(\\d+)\\s*號`));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `虛外字第 ${today}-${String(max + 1).padStart(2, '0')}號`;
}

async function resolveChannelId(prisma: PrismaClient): Promise<string | null> {
  const envChannel = process.env.DISCORD_CHANNEL_ID?.trim();
  if (envChannel) return envChannel;
  const config = await prisma.siteConfig.findUnique({ where: { id: 1 } });
  return config?.discordChannelId ?? null;
}

async function publishToDiscord(
  prisma: PrismaClient,
  announcement: Announcement,
): Promise<{ via: 'bot' | 'webhook'; messageId: string; channelId: string | null }> {
  const channelId = await resolveChannelId(prisma);
  const result = await publishAnnouncement(announcement, channelId);
  await prisma.announcement.update({
    where: { id: announcement.id },
    data: {
      discordSynced: true,
      discordMessageId: result.messageId,
      discordChannelId: result.channelId,
      discordVia: result.via,
    },
  });
  return result;
}

export function createAdminAnnouncementsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requirePermission('announcements'));

  router.get('/', wrap(async (_req, res) => {
    const prisma = getPrisma() as PrismaClient;
    const items = await prisma.announcement.findMany({
      orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
    });
    res.json(items);
  }));

  router.post('/', wrap(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
      return;
    }
    const prisma = getPrisma() as PrismaClient;
    const { publishTarget, attachments, ...data } = parsed.data;
    const announcement = await prisma.announcement.create({
      data: { ...data, attachments, documentNo: await nextDocumentNo(prisma) },
    });
    await logAudit(prisma, req.user!.discordId, 'announcement.create', 'Announcement', announcement.id, {
      documentNo: announcement.documentNo, publishTarget,
    });

    if (publishTarget === 'site') {
      res.status(201).json({ announcement });
      return;
    }
    try {
      const discord = await publishToDiscord(prisma, announcement);
      await logAudit(prisma, req.user!.discordId, 'announcement.publishDiscord', 'Announcement', announcement.id, discord);
      const fresh = await prisma.announcement.findUnique({ where: { id: announcement.id } });
      res.status(201).json({ announcement: fresh, discord });
    } catch (error) {
      const message = error instanceof DiscordError ? error.message : 'discord publish failed';
      res.status(502).json({ error: message, announcement });
    }
  }));

  router.put('/:id', wrap(async (req, res) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid body' });
      return;
    }
    const prisma = getPrisma() as PrismaClient;
    const existing = await prisma.announcement.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'announcement not found' });
      return;
    }
    const announcement = await prisma.announcement.update({
      where: { id: existing.id },
      data: { ...parsed.data, edited: true },
    });
    await logAudit(prisma, req.user!.discordId, 'announcement.update', 'Announcement', announcement.id);
    res.json({ announcement });
  }));

  router.post('/:id/publish-discord', wrap(async (req, res) => {
    const prisma = getPrisma() as PrismaClient;
    const existing = await prisma.announcement.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'announcement not found' });
      return;
    }
    try {
      const discord = await publishToDiscord(prisma, existing);
      await logAudit(prisma, req.user!.discordId, 'announcement.publishDiscord', 'Announcement', existing.id, discord);
      const fresh = await prisma.announcement.findUnique({ where: { id: existing.id } });
      res.json({ announcement: fresh, discord });
    } catch (error) {
      const message = error instanceof DiscordError ? error.message : 'discord publish failed';
      res.status(error instanceof DiscordError && error.status === 503 ? 503 : 502).json({ error: message });
    }
  }));

  router.delete('/:id', wrap(async (req, res) => {
    const parsed = z
      .object({ scope: z.enum(['site', 'discord', 'both']).default('both') })
      .safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid scope' });
      return;
    }
    const { scope } = parsed.data;
    const prisma = getPrisma() as PrismaClient;
    const existing = await prisma.announcement.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'announcement not found' });
      return;
    }

    let discordDeleted: string | null = null;
    if (scope !== 'site' && existing.discordMessageId) {
      try {
        discordDeleted = await deleteAnnouncementMessage({
          messageId: existing.discordMessageId,
          channelId: existing.discordChannelId,
          via: existing.discordVia,
        });
      } catch (error) {
        const message = error instanceof DiscordError ? error.message : 'discord delete failed';
        res.status(502).json({ error: message });
        return;
      }
    }

    if (scope === 'discord') {
      const announcement = await prisma.announcement.update({
        where: { id: existing.id },
        data: { discordSynced: false, discordMessageId: null, discordChannelId: null, discordVia: null },
      });
      await logAudit(prisma, req.user!.discordId, 'announcement.deleteDiscord', 'Announcement', existing.id, { discordDeleted });
      res.json({ ok: true, scope, discordDeleted, announcement });
      return;
    }

    await prisma.announcement.delete({ where: { id: existing.id } });
    await logAudit(prisma, req.user!.discordId, 'announcement.delete', 'Announcement', existing.id, {
      scope, discordDeleted, documentNo: existing.documentNo,
    });
    res.json({ ok: true, scope, discordDeleted });
  }));

  return router;
}
