import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { avatarUrl, errorMessage, useAdminUsers } from '../../lib/api';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import { ErrorNote } from './fields';
import { LoadingState } from '../States';

function fmt(v?: string | null) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('zh-TW', { hour12: false });
}
function accountCreated(discordId: string) {
  try {
    const ms = Number((BigInt(discordId) >> 22n) + 1420070400000n);
    return fmt(new Date(ms).toISOString());
  } catch { return '—'; }
}
const PREMIUM: Record<number, string> = { 0: '無 Nitro', 1: 'Nitro Classic', 2: 'Nitro', 3: 'Nitro Basic' };

export function UsersTab() {
  const q = useAdminUsers();
  const [term, setTerm] = useState('');
  const users = useMemo(() => {
    const t = term.trim().toLowerCase();
    const list = q.data ?? [];
    if (!t) return list;
    return list.filter((u) => [u.discordName, u.username, u.globalName, u.discordId, u.travelerRecord?.name, u.travelerRecord?.residencePermitNo]
      .some((v) => v?.toLowerCase().includes(t)));
  }, [q.data, term]);

  if (q.isPending) return <LoadingState label="載入登入用戶中…" />;
  if (q.isError) return <ErrorNote message={errorMessage(q.error)} />;

  return (
    <div className="min-w-0 max-w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">已透過 Discord 帳號登入的人</h2>
          <p className="mt-1 text-sm text-muted">共 {(q.data ?? []).length} 人，顯示 Discord 公開資料供核對（不含 email）。舊帳號的詳細欄位會在下次登入後補齊。</p>
        </div>
        <label className="flex min-w-0 items-center gap-2 rounded border border-line bg-panel px-3 py-2">
          <Search className="size-4 shrink-0 text-muted" aria-hidden />
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="搜尋名稱 / ID / 證號" className="min-w-0 bg-transparent text-base outline-none" />
        </label>
      </div>
      {users.length === 0 ? <Card className="px-6 py-12 text-center text-muted">沒有符合的人。</Card> : (
        <div className="grid gap-4">
          {users.map((u) => {
            const av = avatarUrl(u);
            const banner = u.banner ? `https://cdn.discordapp.com/banners/${u.discordId}/${u.banner}.png?size=600` : null;
            return (
              <Card key={String(u.id)} className="min-w-0 max-w-full overflow-hidden">
                {banner ? <img src={banner} alt="" className="h-24 w-full object-cover" /> : null}
                <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
                  {av ? <img src={av} alt="" className="size-16 shrink-0 rounded-full object-cover" /> :
                    <div className="grid size-16 shrink-0 place-items-center rounded-full bg-panel text-xl font-bold text-neon">{u.discordName.slice(0, 1)}</div>}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words font-heading text-xl font-bold">{u.globalName || u.discordName}</p>
                      {u.role ? <Badge>{u.role}</Badge> : null}
                      {u.verified ? <Badge variant="secondary">email 已驗證</Badge> : null}
                      {u.mfaEnabled ? <Badge variant="secondary">2FA</Badge> : null}
                    </div>
                    <p className="mt-1 break-all text-sm text-muted">
                      @{u.username ?? '（下次登入補齊）'}{u.discriminator && u.discriminator !== '0' ? `#${u.discriminator}` : ''} · ID {u.discordId}
                    </p>
                    <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                      <div>Discord 帳號建立：{accountCreated(u.discordId)}</div>
                      <div>首次登入官網：{fmt(u.createdAt)}</div>
                      <div>最後登入：{fmt(u.lastLoginAt)}</div>
                      <div>語言：{u.locale ?? '—'} · {u.premiumType == null ? 'Nitro —' : u.premiumType === 0 && u.banner ? '目前無 Nitro（橫幅為到期後保留）' : PREMIUM[u.premiumType] ?? `Nitro 類型 ${u.premiumType}`}</div>
                      <div>申請表單：{u._count?.submissions ?? 0} 筆</div>
                      <div>旅客綁定：{u.travelerRecord ? `${u.travelerRecord.name}（${u.travelerRecord.residencePermitNo ?? '無證號'}，${u.travelerRecord.status}）` : '未綁定'}</div>
                    </dl>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
