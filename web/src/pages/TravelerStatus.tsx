import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, LogIn, Search, Stamp } from 'lucide-react';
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

function PermitLookup() {
  const [permitNo, setPermitNo] = useState('');
  const [result, setResult] = useState<TravelerStatusLookup | null>(null);
  const lookup = useMutation({
    mutationFn: travelerStatusApi.lookup,
    onSuccess: (data) => setResult(data),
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
          <span className="flex items-center rounded-l-md border border-r-0 border-line bg-white/[0.04] px-3 font-mono text-sm text-muted">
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

      {lookup.isError ? (
        <p className="mt-4 text-sm text-red-300">{errorMessage(lookup.error)}</p>
      ) : result ? (
        result.found ? (
          <div className="mt-5 rounded-md border border-line bg-white/[0.02] px-4 py-4">
            <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
              {result.name}
              <StatusBadge status={result.status} />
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
