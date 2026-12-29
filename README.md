# 虛境民主共和國 VDR — 官方網站平台

微國家「虛境民主共和國」（VDR）的官方網站與後台管理系統。

- 前台：https://zhangiskris.github.io/Veridia-official-Government-website/
- API：https://veridia-api-official.onrender.com

## 技術架構

```
veridia-official/
├─ web/      # React + Vite + TypeScript + Tailwind（GitHub Pages）
└─ server/   # Express + TypeScript + Prisma（Render）
   └─ prisma/  # schema.prisma、migrations/、seed.ts
```

- 前台建置產物推送到 Pages 倉庫 `Veridia-official-Government-website` 的 `main` 根目錄；原始碼留在本倉庫。
- 後端部署於 Render，資料庫為 Neon Postgres，`prisma migrate deploy` 套用遷移。
- 登入只走 Discord OAuth（無備用登入），session 以 cookie 保存；一般訪客也可登入填表單，有權限者進後台。
- 表單圖片自動縮圖後直接存資料庫，不使用外部物件儲存。

## 主要功能

- **公告**：文號自動編為「虛外字第 YYYYMMDD-NN號」，Discord 預覽可直接編輯、發布以編輯版為準；「建交」分類自動套模板；首頁卡片點開全文（Markdown 渲染）；Discord 連結嵌入國旗大圖。
- **國家象徵與國歌**：國旗、國徽與國歌卡《自由之風的吹拂》（點了才串流載入）。
- **微國家百科、邦交國**：百科卡片支援內文視窗與外部連結；邦交國可上傳旗幟（照原始比例顯示）與排序。
- **線上申請表單**：表單設計器與公開填表；填寫前須登入 Discord，一帳號一份表單一筆，待審可編輯、已審唯讀；居留證申請可選填上傳護照照片（最多 8 張）；申請審核、刪除與駁回冷卻、表單強制刪除；申請頁顯示「我的申請審核狀況」。
- **入境旅客歸檔**（僅管理員）：手動建檔、搜尋、標記離境/重新入境、已通過居留證申請一鍵轉入、Discord 帳號綁定與預綁。居留證號固定前綴 `VDR-D`。
- **居留證條碼防偽**：後台生成 QR Code + Code 128 去背透明 PNG 貼證；QR 內含證號與資料庫 Token，可換發使舊 QR 失效。前台「入境狀態查詢」可輸入證號（遮罩顯示）或上傳圖片掃碼（Token 全過才給完整資料卡），含貼錯防護與查詢限流。
- **國民資料歸檔**（僅管理員）：身分證號 `VDR-C` + 9 碼、護照號純隨機 9 碼（MRZ 用）可換發，兩者皆可切換有效/無效並附 QR 防偽；前台「國民證件查驗」掃碼認定是否為虛境核發。
- **Discord 登入用戶**（僅管理員）：查看登入過官網的 Discord 用戶資料、申請筆數與旅客綁定狀態，可搜尋核對。

## 本機開發

需求：Node 20+、PostgreSQL（本機或 Neon 免費實例）。環境變數清單見 `.env.example`（值只放本機 `.env` 與 Render 後台，不要寫進倉庫）。

```bash
# 後端
cd server
cp ../.env.example .env   # 填入 DATABASE_URL 等
npm install
npm run prisma:migrate    # prisma migrate deploy
npm run dev               # http://localhost:3001/healthz

# 前端（另開終端）
cd web
npm install
npm run dev               # http://localhost:3000
```

其他指令：`npm run typecheck`（web / server 皆有）、web `npm run build`、server `npm run build` 與 `npm start`。`npm run seed` 會寫入預設內容，**不要對正式資料庫隨意重跑**（可能覆蓋表單）。

## 部署

- **API（Render）**：推 `main` 後自動部署；Root Directory `server`，Health Check Path `/healthz`。Discord Developer Portal 的 Redirect URI 須指向 API 網域的 OAuth callback。
- **前台（GitHub Pages）**：`web/` 建置後把產物推到 Pages 倉庫 `main` 根目錄。**每次部署必須同步 `index.html` 與 `404.html`**（SPA fallback），並驗證 `/` 與 `/admin` 重新整理引用同一新 bundle；漏同步 `404.html` 會讓後台重新整理載到舊版。
- 資料庫每週自動備份至本機私人資料夾（保留最近 4 份），不推 GitHub。
