import cors from 'cors';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { z } from 'zod';
import { getPrisma } from './db';
import { defaultSiteConfig } from './defaults';
import { createAuthRouter } from './auth';
import { createAdminAnnouncementsRouter } from './adminAnnouncements';
import {
  createAdminAlliesRouter,
  createAdminMembersRouter,
  createAdminPagesRouter,
  createAdminSettingsRouter,
  createAdminSymbolsRouter,
  createAdminWikiRouter,
} from './adminContent';
import { createAdminTravelersRouter, createTravelerStatusRouter } from './adminTravelers';
import { createAdminCitizensRouter, createCitizenStatusRouter } from './adminCitizens';
import { createAdminUsersRouter } from './adminUsers';
import {
  createAdminFormsRouter,
  createAdminSubmissionsRouter,
  createPublicFormsRouter,
} from './forms';

const slugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'invalid slug');

function allowedOrigins(): string[] {
  const raw = process.env.WEB_ORIGIN?.trim();
  if (!raw) {
    return ['http://localhost:3000'];
  }
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

function wrap(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };
}

/** Sends 503 when the database is not configured; returns prisma otherwise. */
function requirePrisma(res: Response) {
  const prisma = getPrisma();
  if (!prisma) {
    res.status(503).json({ error: 'database not configured' });
    return null;
  }
  return prisma;
}

function parseSlug(req: Request, res: Response): string | null {
  const parsed = slugSchema.safeParse(req.params.slug);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid slug' });
    return null;
  }
  return parsed.data;
}

export function createApp(): Express {
  const app = express();
  const origins = allowedOrigins();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        // Non-browser clients (curl, health checks) send no Origin.
        if (!origin || origins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    }),
  );
  app.use(express.json({ limit: '24mb' }));

  app.use('/api/auth', createAuthRouter());
  app.use('/api/admin/announcements', createAdminAnnouncementsRouter());
  app.use('/api/admin/symbols', createAdminSymbolsRouter());
  app.use('/api/admin/wiki', createAdminWikiRouter());
  app.use('/api/admin/allies', createAdminAlliesRouter());
  app.use('/api/admin/pages', createAdminPagesRouter());
  app.use('/api/admin/settings', createAdminSettingsRouter());
  app.use('/api/admin/members', createAdminMembersRouter());
  app.use('/api/admin/forms', createAdminFormsRouter());
  app.use('/api/admin/submissions', createAdminSubmissionsRouter());
  app.use('/api/admin/travelers', createAdminTravelersRouter());
  app.use('/api/admin/citizens', createAdminCitizensRouter());
  app.use('/api/admin/users', createAdminUsersRouter());
  app.use('/api', createTravelerStatusRouter());
  app.use('/api', createCitizenStatusRouter());
  app.use('/api', createPublicFormsRouter());

  app.get('/healthz', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get(
    '/api/site-config',
    wrap(async (_req, res) => {
      const prisma = getPrisma();
      if (!prisma) {
        res.json(defaultSiteConfig);
        return;
      }
      const config = await prisma.siteConfig.findUnique({ where: { id: 1 } });
      res.json(config ?? defaultSiteConfig);
    }),
  );

  app.get(
    '/api/announcements',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const announcements = await prisma.announcement.findMany({
        orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
      });
      res.json(announcements);
    }),
  );

  app.get(
    '/api/symbols',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const symbols = await prisma.nationalSymbol.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      res.json(symbols);
    }),
  );

  app.get(
    '/api/og-image',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const flag = await prisma.nationalSymbol.findFirst({
        where: { category: '國旗' },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      if (!flag?.imageUrl) {
        res.status(404).json({ error: 'flag not found' });
        return;
      }
      if (/^https?:\/\//i.test(flag.imageUrl)) {
        res.redirect(302, flag.imageUrl);
        return;
      }
      const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(flag.imageUrl);
      if (!match) {
        res.status(404).json({ error: 'flag image unavailable' });
        return;
      }
      const buffer = match[2]
        ? Buffer.from(match[3], 'base64')
        : Buffer.from(decodeURIComponent(match[3]), 'utf8');
      if (buffer.length === 0) {
        res.status(404).json({ error: 'flag image unavailable' });
        return;
      }
      // Sniff actual format; stored data URLs may declare png for jpeg bytes.
      let contentType = match[1] || 'application/octet-stream';
      if (buffer[0] === 0xff && buffer[1] === 0xd8) contentType = 'image/jpeg';
      else if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) contentType = 'image/png';
      else if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') contentType = 'image/gif';
      else if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') contentType = 'image/webp';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    }),
  );

  app.get(
    '/api/wiki',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const entries = await prisma.wikiEntry.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      res.json(entries);
    }),
  );

  app.get(
    '/api/allies',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const allies = await prisma.diplomaticRelation.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      res.json(allies);
    }),
  );

  app.get(
    '/api/pages',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const pages = await prisma.customPage.findMany({
        where: { published: true, showInNav: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { slug: true, title: true },
      });
      res.json(pages);
    }),
  );

  app.get(
    '/api/pages/:slug',
    wrap(async (req, res) => {
      const slug = parseSlug(req, res);
      if (!slug) return;
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const page = await prisma.customPage.findFirst({
        where: { slug, published: true },
      });
      if (!page) {
        res.status(404).json({ error: 'page not found' });
        return;
      }
      res.json(page);
    }),
  );

  app.get(
    '/api/forms',
    wrap(async (_req, res) => {
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const forms = await prisma.formTemplate.findMany({
        where: { published: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      res.json(forms);
    }),
  );

  app.get(
    '/api/forms/:slug',
    wrap(async (req, res) => {
      const slug = parseSlug(req, res);
      if (!slug) return;
      const prisma = requirePrisma(res);
      if (!prisma) return;
      const form = await prisma.formTemplate.findFirst({
        where: { slug, published: true },
      });
      if (!form) {
        res.status(404).json({ error: 'form not found' });
        return;
      }
      res.json(form);
    }),
  );

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'not found' });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(error);
    if (res.headersSent) {
      return;
    }
    res.status(500).json({ error: 'internal server error' });
  });

  return app;
}
