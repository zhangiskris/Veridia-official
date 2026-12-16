# 虛境民主共和國 VDR — 官方網站平台

微國家「虛境民主共和國」(VDR) 官方門戶網站與後台管理系統。公開網站提供國家象徵、公告、微國家百科、邦交國列表、自訂頁面與線上申請表單；後台以 Discord 身分登入，依身分組權限管理內容，公告可同步到 Discord 頻道。

> 目前進度：Phase 1 骨架（monorepo、Prisma schema + migration + seed、公開 API、公開頁面骨架）。登入、後台 CRUD、Discord 發布、檔案上傳為後續階段。

## 架構

```
veridia-official/
├─ web/                 # React 18 + Vite + TypeScript + Tailwind（Render Static Site）
├─ server/              # Node 20 + Express + TypeScript + Zod（Render Web Service）
│  └─ prisma/           # schema.prisma、migrations/、seed.ts
├─ .github/workflows/   # CI：tsc --noEmit + build（web / server）
└─ .env.example
```

- 資料庫：PostgreSQL + Prisma（`prisma migrate deploy` 套用遷移）
- 檔案儲存（Phase 5）：S3 相容私有 bucket（Cloudflare R2 / AWS S3），預簽名 PUT 上傳、預簽名 GET 讀取（300 秒）。禁止存資料庫或 Render 本機磁碟。
- 認證（Phase 2）：Discord OAuth2 authorization code flow，session 以 HttpOnly + Secure + SameSite=Lax cookie 保存。

## 本機開發

需求：Node 20+、PostgreSQL（本機或 Neon/Supabase 免費實例）。

```bash
# 後端
cd server
cp ../.env.example .env   # 填入 DATABASE_URL 等
npm install
npx prisma migrate deploy # 或開發時 npx prisma migrate dev
npm run seed              # 預設 SiteConfig、六份表單範本、範例內容
npm run dev               # http://localhost:3001/healthz

# 前端（另開終端）
cd web
npm install
npm run dev               # http://localhost:3000
```

未設定 `DATABASE_URL` 時：`/healthz` 與 `/api/site-config`（預設值）仍可用，其餘公開 API 回 `503 { "error": ... }`，前端顯示 fallback 內容。

## Render 部署

1. **PostgreSQL**：Render 免費 Postgres 有到期限制；長期建議用 Neon / Supabase 免費 Postgres，把 `DATABASE_URL` 填入 Web Service 環境變數即可，Render 只跑前後端。
2. **Web Service（後端）**：Root Directory `server`；Build `npm ci && npx prisma migrate deploy && npm run build`；Start `node dist/index.js`；Health Check Path `/healthz`。
3. **Static Site（前端）**：Root Directory `web`；Build `npm ci && npm run build`；Publish Directory `dist`；Rewrite `/* → /index.html`（SPA 路由）。Build 環境變數 `VITE_API_ORIGIN=https://<api>.onrender.com`。
4. **Cron Job（Phase 3+）**：每 10 分鐘 `POST https://<api>.onrender.com/api/internal/sync-discord`，Header `Authorization: Bearer $CRON_SECRET`。
5. 開啟 Auto Deploy：`main` 合併後自動上線。

環境變數以 Render Environment Group 集中管理，完整清單見 `.env.example`：
`DATABASE_URL`、`SESSION_SECRET`、`CRON_SECRET`、`DISCORD_CLIENT_ID`、`DISCORD_CLIENT_SECRET`、`DISCORD_LOGIN_CLIENT_ID`、`DISCORD_LOGIN_CLIENT_SECRET`、`DISCORD_BOT_TOKEN`、`DISCORD_CHANNEL_ID`、`DISCORD_WEBHOOK_URL`、`S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_REGION`、`WEB_ORIGIN`、`API_ORIGIN`。

注意：

- Discord Developer Portal 的 Redirect URI 必須填 `https://<api>.onrender.com/api/auth/discord/callback`。
- CORS 只允許 `WEB_ORIGIN`，cookie 需 `credentials: true`。
- Render 免費方案閒置 15 分鐘會休眠，首次請求較慢（冷啟動）。
- 私有檔案一律放 S3/R2，不要放 Render 磁碟（非永久）。

## GitHub 流程

- `main` 為可部署版本；功能用 `feat/xxx` 分支並發 PR，一個 PR 一個功能，附變更說明與測試方式。
- CI（`.github/workflows/ci.yml`）：安裝依賴、`tsc --noEmit`、build，web 與 server 都通過才合併。

## 交付階段

1. ✅ 骨架 + Prisma schema + 遷移 + seed（六份預設表單、預設 SiteConfig）
2. Discord OAuth 登入與權限中介層
3. 公告 CRUD + 官網動態 + Discord 發布與刪除（Bot 優先、Webhook 備援）
4. 國家象徵、百科、邦交國、網站設定、自訂頁面
5. 表單設計後台 + 公開表單填寫 + 私有附件上傳與預簽名下載
6. 表單回覆管理
7. Render 三服務部署與 Cron 同步
