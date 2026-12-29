import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ImageUp, Loader2, Search, ShieldCheck } from 'lucide-react';
import { avatarUrl, citizenStatusApi, errorMessage } from '../lib/api';
import type { CitizenStatusLookup } from '../lib/types';
import { PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { cn } from '../lib/utils';

/** 國民證件查驗：輸入身分證號（VDR-C + 9 碼）或護照號（9 碼）查詢，
 *  只顯示遮罩姓名與有效/作廢狀態；上傳證件圖片掃 QR，Token 全過
 *  且證件有效才顯示完整資料卡並標示「虛境核發」。 */

const inputClass =
  'w-full rounded-md border border-line bg-white/[0.03] px-4 py-3 text-base text-ink placeholder:text-muted/70 outline-none transition-colors focus:border-neon/60';

function dateLabel(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function fmtDateTime(v?: string | null) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('zh-TW', { hour12: false });
}
function accountCreated(discordId: string) {
  try {
    const ms = Number((BigInt(discordId) >> 22n) + 1420070400000n);
    return fmtDateTime(new Date(ms).toISOString());
  } catch {
    return '—';
  }
}

/** Scan every QR / barcode in an uploaded image and pull out citizen
 *  document numbers (VDR-C ID card / 9-digit passport), ignoring unrelated
 *  codes. Runs fully in the browser; the image never leaves the device. */
async function scanDocumentNumbers(
  file: File,
): Promise<{ numbers: string[]; totalCodes: number; verifyToken?: string }> {
  const values: string[] = [];
  const bitmap = await createImageBitmap(file).catch(() => null);
  const Detector = (
    window as unknown as {
      BarcodeDetector?: new (o?: object) => {
        detect: (src: ImageBitmap) => Promise<Array<{ rawValue: string }>>;
      };
    }
  ).BarcodeDetector;
  if (bitmap && Detector) {
    try {
      const codes = await new Detector().detect(bitmap);
      values.push(...codes.map((c) => c.rawValue));
    } catch {
      /* fall through to zxing */
    }
  }
  if (values.length === 0) {
    const {
      MultiFormatReader,
      BinaryBitmap,
      HybridBinarizer,
      DecodeHintType,
      BarcodeFormat,
      RGBLuminanceSource,
    } = await import('@zxing/library');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('bad image'));
        img.src = url;
      });
      const hints = new Map<any, any>([
        [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128]],
        [DecodeHintType.TRY_HARDER, true],
      ]);
      const reader = new MultiFormatReader();
      reader.setHints(hints);
      const regions: Array<[number, number, number, number]> = [
        [0, 0, 1, 1],
        [0, 0, 0.65, 0.65],
        [0.35, 0, 0.65, 0.65],
        [0, 0.35, 0.65, 0.65],
        [0.35, 0.35, 0.65, 0.65],
        [0, 0, 1, 0.55],
        [0, 0.45, 1, 0.55],
        [0, 0, 0.55, 1],
        [0.45, 0, 0.55, 1],
      ];
      for (const [rx, ry, rw, rh] of regions) {
        const sw = Math.round(img.naturalWidth * rw);
        const sh = Math.round(img.naturalHeight * rh);
        const scale = Math.min(1, 2000 / Math.max(sw, sh));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(sw * scale));
        canvas.height = Math.max(1, Math.round(sh * scale));
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(
          img,
          img.naturalWidth * rx,
          img.naturalHeight * ry,
          sw,
          sh,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const lum = new Uint8ClampedArray(canvas.width * canvas.height);
        for (let i = 0; i < lum.length; i++) {
          lum[i] =
            data.data[i * 4] * 0.299 + data.data[i * 4 + 1] * 0.587 + data.data[i * 4 + 2] * 0.114;
        }
        try {
          const binary = new BinaryBitmap(
            new HybridBinarizer(new RGBLuminanceSource(lum, canvas.width, canvas.height)),
          );
          const text = reader.decodeWithState(binary).getText();
          if (!values.includes(text)) values.push(text);
        } catch {
          /* nothing readable in this region */
        }
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const numbers = new Set<string>();
  let verifyToken: string | undefined;
  for (const v of values) {
    const signed = v.match(/VDR1\.(VDR-C\d{9}|\d{9})\.([A-Za-z0-9_-]+)/i);
    if (signed) {
      numbers.add(signed[1].toUpperCase());
      verifyToken = signed[2];
      continue;
    }
    const upper = v.trim().toUpperCase();
    for (const m of upper.matchAll(/VDR-C\d{9}/g)) numbers.add(m[0]);
    if (/^\d{9}$/.test(upper)) numbers.add(upper);
  }
  return { numbers: [...numbers], totalCodes: values.length, verifyToken };
}

function ResultCard({ result }: { result: CitizenStatusLookup }) {
  const invalid = result.status === '已作廢';
  const kindLabel = result.kind === 'passport' ? '護照' : '身分證';
  return (
    <div className="mt-5 overflow-hidden rounded-md border border-line bg-white/[0.02]">
      {result.verified && result.boundUser?.banner ? (
        <img
          src={`https://cdn.discordapp.com/banners/${result.boundUser.discordId}/${result.boundUser.banner}.png?size=600`}
          alt=""
          className="h-24 w-full object-cover"
        />
      ) : null}
      <div className="px-4 py-4">
        <div className="flex flex-col gap-4 sm:flex-row">
          {result.verified && result.boundUser && avatarUrl(result.boundUser) ? (
            <img
              src={avatarUrl(result.boundUser) as string}
              alt=""
              className="size-16 shrink-0 rounded-full object-cover"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
              {result.verified && result.boundUser
                ? result.boundUser.globalName || result.boundUser.discordName
                : result.verified && result.fullName
                  ? result.fullName
                  : result.name}
              <Badge variant={invalid ? 'secondary' : 'default'}>
                {kindLabel}{invalid ? '已作廢（無效）' : '有效'}
              </Badge>
              {result.verified ? (
                <Badge>
                  <ShieldCheck className="size-3.5" aria-hidden />
                  虛境核發 · 防偽驗證通過
                </Badge>
              ) : null}
              {result.verified && result.boundUser?.role ? (
                <Badge variant="secondary">{result.boundUser.role}</Badge>
              ) : null}
              {result.verified && result.boundUser?.verified ? (
                <Badge variant="secondary">email 已驗證</Badge>
              ) : null}
              {result.verified && result.boundUser?.mfaEnabled ? (
                <Badge variant="secondary">2FA</Badge>
              ) : null}
            </p>
            {invalid ? (
              <p className="mt-2 text-sm leading-relaxed text-red-300">
                這本{kindLabel}已作廢、無效{result.revokedAt ? `（作廢於 ${dateLabel(result.revokedAt)}）` : ''}，
                即使條碼格式正確也不代表證件有效。
              </p>
            ) : null}
            {result.verified && result.boundUser ? (
              <>
                <p className="mt-1 break-all text-sm text-muted">
                  @{result.boundUser.username ?? '（下次登入補齊）'}
                  {result.boundUser.discriminator && result.boundUser.discriminator !== '0'
                    ? `#${result.boundUser.discriminator}`
                    : ''}{' '}
                  · ID {result.boundUser.discordId}
                </p>
                <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                  <div>Discord 帳號建立：{accountCreated(result.boundUser.discordId)}</div>
                  <div>首次登入官網：{fmtDateTime(result.boundUser.createdAt)}</div>
                  <div>最後登入：{fmtDateTime(result.boundUser.lastLoginAt)}</div>
                  <div>
                    語言：{result.boundUser.locale ?? '—'} ·{' '}
                    {result.boundUser.banner ? '有個人橫幅' : 'Nitro 狀態未提供'}
                  </div>
                  <div>申請表單：{result.boundUser._count?.submissions ?? 0} 筆</div>
                  <div>
                    國民綁定：{result.fullName}
                    {result.idCardNo ? `（${result.idCardNo}）` : ''}
                  </div>
                </dl>
              </>
            ) : null}
            {result.verified && !result.boundUser ? (
              <p className="mt-1.5 text-sm text-muted">
                尚未綁定 Discord 帳號{result.discordId ? `（已預綁 ID ${result.discordId}）` : ''}
              </p>
            ) : null}
            <p className="mt-2 break-words text-sm leading-relaxed text-muted">
              {result.verified && result.idCardNo ? `身分證號：${result.idCardNo} · ` : ''}
              {result.verified && result.passportNo ? `護照號：${result.passportNo} · ` : ''}
              {result.nationality ? `國籍：${result.nationality}` : ''}
              {result.kind === 'passport' && result.issuedAt
                ? ` · 護照核發：${dateLabel(result.issuedAt)}`
                : ''}
            </p>
            {result.verified && result.note ? (
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted">備註：{result.note}</p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CitizenStatusPage() {
  const [number, setNumber] = useState('');
  const [result, setResult] = useState<CitizenStatusLookup | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const lookup = useMutation({
    mutationFn: (n: string) => citizenStatusApi.lookup(n),
    onSuccess: (data) => setResult(data),
  });

  const scan = useMutation({
    mutationFn: async (file: File) => {
      const { numbers, totalCodes, verifyToken } = await scanDocumentNumbers(file);
      if (numbers.length === 0) {
        return {
          found: false as const,
          note:
            totalCodes > 0
              ? `圖片裡掃到 ${totalCodes} 個條碼，但都不是虛境身分證或護照的格式，已自動忽略。`
              : '圖片裡沒有掃到任何 QR Code 或條碼，請確認圖片清晰完整。',
        };
      }
      if (numbers.length > 1) {
        return {
          found: false as const,
          note: `圖片裡有兩個不同證號的條碼（${numbers.join('、')}），證件條碼不一致，請確認是否貼錯，無法驗證。`,
        };
      }
      const n = numbers[0];
      const data = await citizenStatusApi.lookup(n, verifyToken);
      if (!data.found) {
        return {
          found: false as const,
          note: `辨識出證號 ${n}，但查無資料，請確認是否為虛境正式核發的證件。`,
        };
      }
      const kindLabel = data.kind === 'passport' ? '護照' : '身分證';
      return {
        found: true as const,
        data,
        note:
          data.status === '已作廢'
            ? `掃到 ${totalCodes} 個條碼，${kindLabel}號 ${n} 已作廢、無效。`
            : data.verified
              ? `掃到 ${totalCodes} 個條碼，${kindLabel}號 ${n} 防偽驗證通過，確認為虛境核發。`
              : data.tokenChecked
                ? `掃到 ${totalCodes} 個條碼，${kindLabel}號 ${n} 存在，但防偽 Token 不符，請注意可能是偽造或已換發的舊證。`
                : `掃到 ${totalCodes} 個條碼，已自動辨識出${kindLabel}號 ${n}（未含防偽 QR，僅供查詢）。`,
      };
    },
    onSuccess: (r) => {
      if (r.found) {
        setScanNote(r.note);
        setScanError(null);
        setResult(r.data);
      } else {
        setScanNote(null);
        setScanError(r.note);
      }
    },
    onError: (e) => setScanError(errorMessage(e)),
  });

  const submitNumber = () => {
    const raw = number.trim().toUpperCase().replace(/\s+/g, '');
    if (!raw) return;
    // Accept VDR-C + 9 digits, bare 9 digits after the prefix, or a
    // 9-digit passport number. A bare 9-digit input is ambiguous, so it is
    // treated as a passport number; ID lookup needs the VDR-C prefix or
    // the C marker.
    lookup.mutate(raw);
  };

  return (
    <div>
      <PageHeading
        eyebrow="Citizen Documents"
        title="國民證件查驗"
        description="查驗虛境核發的身分證與護照：輸入證號只顯示遮罩姓名與有效狀態，上傳證件圖片掃 QR，防偽全過才顯示完整資料。"
      />
      <div className="flex max-w-3xl flex-col gap-5">
        <Card className="px-5 py-6 sm:px-7">
          <h2 className="flex items-center gap-2 font-heading text-xl font-bold">
            <Search className="size-5 text-neon" aria-hidden />
            以證號查詢
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            身分證請輸入完整證號（例如 VDR-C123456789），護照請輸入 9 碼護照號。為保護隱私，姓名僅顯示首字。
          </p>
          <form
            className="mt-5 flex flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              submitNumber();
            }}
          >
            <input
              className={cn(inputClass, 'min-w-0 flex-1 font-mono')}
              value={number}
              onChange={(e) => setNumber(e.target.value.toUpperCase())}
              placeholder="VDR-C123456789 或 9 碼護照號"
              aria-label="身分證號或護照號"
              maxLength={64}
              autoComplete="off"
            />
            <Button type="submit" disabled={lookup.isPending || !number.trim()} className="shrink-0">
              {lookup.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              查詢
            </Button>
          </form>
          <div className="mt-3">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line px-4 py-3 text-sm text-muted transition-colors hover:border-neon/60 hover:text-neon">
              {scan.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <ImageUp className="size-4" aria-hidden />
              )}
              上傳證件圖片自動辨識（QR Code / 條碼）
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={scan.isPending}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) scan.mutate(f);
                  e.target.value = '';
                }}
              />
            </label>
            <p className="mt-1.5 text-xs text-muted">
              圖片只在你的裝置上辨識，不會上傳。圖上就算蓋了其他 QR Code，也只會認虛境證件格式的那個。
            </p>
            {scanNote ? <p className="mt-2 text-sm text-neon">{scanNote}</p> : null}
          </div>

          {scanError ? (
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
              role="alertdialog"
              aria-modal="true"
              aria-label="辨識失敗"
            >
              <div className="w-full max-w-md rounded-lg border border-red-400/40 bg-[#0b0f10] px-5 py-5">
                <h3 className="font-heading text-lg font-bold text-red-200">證件辨識失敗</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{scanError}</p>
                <Button type="button" className="mt-4 w-full" onClick={() => setScanError(null)}>
                  知道了
                </Button>
              </div>
            </div>
          ) : null}

          {lookup.isError ? (
            <p className="mt-4 text-sm text-red-300">{errorMessage(lookup.error)}</p>
          ) : result ? (
            result.found ? (
              <ResultCard result={result} />
            ) : (
              <p className="mt-5 rounded-md border border-line bg-white/[0.02] px-4 py-4 text-sm text-muted">
                查無資料，請確認證號是否正確（身分證需含 VDR-C 前綴）。
              </p>
            )
          ) : null}
        </Card>
      </div>
    </div>
  );
}
