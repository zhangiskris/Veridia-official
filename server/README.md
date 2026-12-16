# veridia-official server

Node 20+ / Express / TypeScript / Zod / Prisma / PostgreSQL API for the
Veridia （虛境民主共和國） official site.

## Develop

```bash
npm install
cp .env.example .env   # set DATABASE_URL, PORT, WEB_ORIGIN
npx prisma migrate deploy
npm run prisma:seed
npm run dev            # tsx watch, default port 3001
```

Without `DATABASE_URL` the server still boots: `GET /healthz` returns
`{ "ok": true }`, `GET /api/site-config` returns the default config, and
the other `/api/*` endpoints return `503 { "error": "database not configured" }`.

## Build / start

```bash
npm run build   # prisma generate && tsc -p tsconfig.build.json
npm start       # node dist/index.js
```

## Public API

- `GET /healthz`
- `GET /api/site-config`
- `GET /api/announcements`
- `GET /api/symbols`
- `GET /api/wiki`
- `GET /api/allies`
- `GET /api/pages/:slug` (published pages only)
- `GET /api/forms` (published templates only)
- `GET /api/forms/:slug` (published templates only)

Errors are `{ "error": string }`. CORS allows only `WEB_ORIGIN`
(comma-separated for multiple origins; default `http://localhost:3000`)
with credentials.
