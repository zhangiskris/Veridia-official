import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ImageUp, Loader2, LogIn, Search, Stamp } from 'lucide-react';
import { discordLoginUrl, errorMessage, travelerStatusApi, useMe } from '../lib/api';
import type { TravelerStatusLookup } from '../lib/types';
import { PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Button, buttonVariants } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { cn } from '../lib/utils';

/** 入境狀態查詢：輸入居留證號精確查詢（姓名遮罩），
 *  或登入 Discord 查看與自己帳號綁定的旅客檔案。 */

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

function StatusBadge({ status }: { status?: string }) {
  return (
    <Badge variant={status === '已入境' ? 'default' : 'secondary'}>{status ?? '—'}</Badge>
  );
}


/** Scan every QR / barcode in an uploaded image and pull out VDR permit
 *  numbers, ignoring any unrelated codes pasted onto the card. Runs fully
 *  in the browser; the image never leaves the device. */
async function scanPermitNumbers(file: File): Promise<{ permits: string[]; totalCodes: number; verifyToken?: string }> {
  const values: string[] = [];
  const bitmap = await createImageBitmap(file).catch(() => null);
  const Detector = (window as unknown as { BarcodeDetector?: new (o?: object) => { detect: (src: ImageBitmap) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
  if (bitmap && Detector) {
    try {
      const codes = await new Detector().detect(bitmap);
      values.push(...codes.map((c) => c.rawValue));
    } catch { /* fall through to zxing */ }
  }
  if (values.length === 0) {
    const { MultiFormatReader, BinaryBitmap, HybridBinarizer, DecodeHintType, BarcodeFormat, RGBLuminanceSource } =
      await import('@zxing/library');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('bad image')); img.src = url; });
      const hints = new Map<any, any>([
        [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128]],
        [DecodeHintType.TRY_HARDER, true],
      ]);
      const reader = new MultiFormatReader();
      reader.setHints(hints);
      // Whole image plus overlapping crops, so several codes on one card
      // can each be found even without native multi-code detection.
      const regions: Array<[number, number, number, number]> = [
        [0, 0, 1, 1], [0, 0, 0.65, 0.65], [0.35, 0, 0.65, 0.65],
        [0, 0.35, 0.65, 0.65], [0.35, 0.35, 0.65, 0.65],
        [0, 0, 1, 0.55], [0, 0.45, 1, 0.55], [0, 0, 0.55, 1], [0.45, 0, 0.55, 1],
      ];
      for (const [rx, ry, rw, rh] of regions) {
        const sw = Math.round(img.naturalWidth * rw);
        const sh = Math.round(img.naturalHeight * rh);
        const scale = Math.min(1, 2000 / Math.max(sw, sh));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(sw * scale));
        canvas.height = Math.max(1, Math.round(sh * scale));
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, img.naturalWidth * rx, img.naturalHeight * ry, sw, sh, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const lum = new Uint8ClampedArray(canvas.width * canvas.height);
        for (let i = 0; i < lum.length; i++) {
          lum[i] = (data.data[i * 4] * 0.299 + data.data[i * 4 + 1] * 0.587 + data.data[i * 4 + 2] * 0.114);
        }
        try {
          const binary = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, canvas.width, canvas.height)));
          const text = reader.decodeWithState(binary).getText();
          if (!values.includes(text)) values.push(text);
        } catch { /* nothing readable in this region */ }
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const permits = new Set<string>();
  let verifyToken: string | undefined;
  for (const v of values) {
    const signed = v.match(/VDR1\.(VDR-D[A-Z0-9][A-Z0-9-]*)\.([A-Za-z0-9_-]+)/i);
    if (signed) {
      permits.add(signed[1].toUpperCase());
      verifyToken = signed[2];
      continue;
    }
    for (const m of v.toUpperCase().matchAll(/VDR-D[A-Z0-9][A-Z0-9-]*/g)) permits.add(m[0]);
  }
  return { permits: [...permits], totalCodes: values.length, verifyToken };
}

function PermitLookup() {
  const [permitNo, setPermitNo] = useState('');
  const [result, setResult] = useState<TravelerStatusLookup | null>(null);
  const lookup = useMutation({
    mutationFn: (permit: string) => travelerStatusApi.lookup(permit),
    onSuccess: (data) => setResult(data),
  });
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const scan = useMutation({
    mutationFn: async (file: File) => {
      const { permits, totalCodes, verifyToken } = await scanPermitNumbers(file);
      if (permits.length === 0) {
        return { found: false as const, note: totalCodes > 0
          ? `圖片裡掃到 ${totalCodes} 個條碼，但都不是虛境居留證的格式，已自動忽略。`
          : '圖片裡沒有掃到任何 QR Code 或條碼，請確認圖片清晰完整。' };
      }
      for (const permit of permits) {
        const data = await travelerStatusApi.lookup(permit, verifyToken);
        if (data.found) return { found: true as const, data, note: data.verified
          ? `掃到 ${totalCodes} 個條碼，居留證號 ${permit} 防偽驗證通過。`
          : data.tokenChecked
            ? `掃到 ${totalCodes} 個條碼，居留證號 ${permit} 存在，但防偽 Token 不符，請注意可能是偽造或已換發的舊證。`
            : `掃到 ${totalCodes} 個條碼，已自動辨識出居留證號 ${permit}（未含防偽 QR，僅供查詢）。` };
      }
      return { found: false as const, note: `辨識出證號 ${permits.join('、')}，但查無資料，請確認是否為正式核發的居留證。` };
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

  return (
    <Card className="px-5 py-6 sm:px-7">
      <h2 className="flex items-center gap-2 font-heading text-xl font-bold">
        <Search className="size-5 text-neon" aria-hidden />
        以居留證號查詢
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        輸入居留證號即可查詢入境狀態（VDR-D 前綴可省略）。為保護隱私，姓名僅顯示首字。
      </p>
      <form
        className="mt-5 flex flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (permitNo.trim()) lookup.mutate(`VDR-D${permitNo.trim()}`);
        }}
      >
        <div className="flex flex-1 items-stretch">
          <span className="flex items-center shrink-0 whitespace-nowrap rounded-l-md border border-r-0 border-line bg-white/[0.04] px-3 font-mono text-sm text-muted">
            VDR-D
          </span>
          <input
            className={cn(inputClass, 'rounded-l-none')}
            value={permitNo}
            onChange={(e) => setPermitNo(e.target.value.toUpperCase().replace(/^VDR-D?/, ''))}
            placeholder="20260001"
            aria-label="居留證號（VDR-D 後面部分）"
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <Button type="submit" disabled={lookup.isPending || !permitNo.trim()} className="shrink-0">
          {lookup.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          查詢
        </Button>
      </form>
      <div className="mt-3">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line px-4 py-3 text-sm text-muted transition-colors hover:border-neon/60 hover:text-neon">
          {scan.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImageUp className="size-4" aria-hidden />}
          上傳居留證圖片自動辨識（QR Code / 條碼）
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
        <p className="mt-1.5 text-xs text-muted">圖片只在你的裝置上辨識，不會上傳。圖上就算蓋了其他 QR Code，也只會認虛境居留證格式的那個。</p>
        {scanNote ? <p className="mt-2 text-sm text-neon">{scanNote}</p> : null}
      </div>

      {scanError ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" role="alertdialog" aria-modal="true" aria-label="辨識失敗">
          <div className="w-full max-w-md rounded-lg border border-red-400/40 bg-[#0b0f10] px-5 py-5">
            <h3 className="font-heading text-lg font-bold text-red-200">居留證辨識失敗</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{scanError}</p>
            <Button type="button" className="mt-4 w-full" onClick={() => setScanError(null)}>知道了</Button>
          </div>
        </div>
      ) : null}
      {lookup.isError ? (
        <p className="mt-4 text-sm text-red-300">{errorMessage(lookup.error)}</p>
      ) : result ? (
        result.found ? (
          <div className="mt-5 rounded-md border border-line bg-white/[0.02] px-4 py-4">
            <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
              {result.verified && result.fullName ? result.fullName : result.name}
              <StatusBadge status={result.status} />
              {result.verified ? <Badge>防偽驗證通過</Badge> : null}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              入境日期：{dateLabel(result.entryDate)}
              {result.exitDate ? ` · 離境日期：${dateLabel(result.exitDate)}` : ''}
              {result.nationality ? ` · 國籍：${result.nationality}` : ''}{result.origin ? ` · 出發地：${result.origin}` : ''}
            </p>
          </div>
        ) : (
          <p className="mt-5 rounded-md border border-line bg-white/[0.02] px-4 py-4 text-sm text-muted">
            查無資料，請確認居留證號是否正確。
          </p>
        )
      ) : null}
    </Card>
  );
}

function MyStatus() {
  const me = useMe();
  const mine = useQuery({
    queryKey: ['my-traveler-status'],
    queryFn: travelerStatusApi.mine,
    enabled: Boolean(me.data),
    retry: false,
  });

  return (
    <Card className="px-5 py-6 sm:px-7">
      <h2 className="flex items-center gap-2 font-heading text-xl font-bold">
        <Stamp className="size-5 text-neon" aria-hidden />
        以 Discord 帳號查詢
      </h2>
      {me.isPending ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          確認登入狀態中…
        </p>
      ) : !me.data ? (
        <>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            若管理員已將你的旅客檔案與 Discord 帳號綁定，登入後即可直接查看自己的入境狀態。
          </p>
          <a
            href={discordLoginUrl('/traveler-status')}
            className={cn(buttonVariants(), 'mt-5 inline-flex items-center gap-2')}
          >
            <LogIn className="size-4" aria-hidden />
            使用 Discord 登入查詢
          </a>
        </>
      ) : mine.isPending ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          查詢綁定狀態中…
        </p>
      ) : mine.isError ? (
        <p className="mt-4 text-sm text-red-300">{errorMessage(mine.error)}</p>
      ) : mine.data?.bound && mine.data.record ? (
        <div className="mt-5 rounded-md border border-line bg-white/[0.02] px-4 py-4">
          <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
            {mine.data.record.name}
            <StatusBadge status={mine.data.record.status} />
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            {mine.data.record.residencePermitNo
              ? `居留證號：${mine.data.record.residencePermitNo} · `
              : ''}
            入境日期：{dateLabel(mine.data.record.entryDate)}
            {mine.data.record.exitDate
              ? ` · 離境日期：${dateLabel(mine.data.record.exitDate)}`
              : ''}
            {mine.data.record.nationality
              ? ` · 國籍：${mine.data.record.nationality}`
              : ''}
            {mine.data.record.origin ? ` · 出發地：${mine.data.record.origin}` : ''}
          </p>
        </div>
      ) : (
        <p className="mt-4 rounded-md border border-line bg-white/[0.02] px-4 py-4 text-sm text-muted">
          你的 Discord 帳號尚未綁定旅客檔案，請聯絡管理員協助綁定。
        </p>
      )}
    </Card>
  );
}

export function TravelerStatusPage() {
  return (
    <div>
      <PageHeading
        eyebrow="Entry Status"
        title="入境狀態查詢"
        description="查詢旅客目前的入境狀態：可輸入居留證號，或登入已綁定的 Discord 帳號查看自己的檔案。"
      />
      <div className="flex max-w-3xl flex-col gap-5">
        <PermitLookup />
        <MyStatus />
      </div>
    </div>
  );
}
