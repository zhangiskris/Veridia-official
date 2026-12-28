import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Barcode, Download, Link2, Loader2, LogIn, LogOut, Pencil, Plus, Search, Stamp, Trash2, Unlink } from 'lucide-react';
import { adminSubmissionsApi, adminTravelersApi, avatarUrl, errorMessage } from '../../lib/api';
import type { TravelerRecord } from '../../lib/types';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import {
  ErrorNote,
  Field,
  Modal,
  NoticeBanner,
  inputClass,
  selectClass,
  type Notice,
} from './fields';

/** 入境旅客歸檔：管理員專屬。手動新增旅客、標記入境/離境，
 *  或從已通過的居留證申請一鍵轉入。 */

const QUERY_KEY = ['admin', 'travelers'] as const;
type Filter = '全部' | '已入境' | '已離境';

function todayTaipei(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
}

function dateLabel(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

interface FormState {
  name: string;
  discordHandle: string;
  discordId: string;
  nationality: string;
  origin: string;
  residencePermitNo: string;
  entryDate: string;
  exitDate: string;
  status: string;
  note: string;
}

const emptyForm = (): FormState => ({
  name: '',
  discordHandle: '',
  discordId: '',
  nationality: '',
  origin: '',
  residencePermitNo: '',
  entryDate: todayTaipei(),
  exitDate: '',
  status: '已入境',
  note: '',
});

function permitSuffix(full?: string | null): string {
  if (!full) return '';
  const u = full.toUpperCase();
  return u.startsWith('VDR-D') ? full.slice(5) : u.startsWith('VDR-') ? full.slice(4) : full;
}

function formFromRecord(r: TravelerRecord): FormState {
  return {
    name: r.name,
    discordHandle: r.discordHandle ?? '',
    discordId: r.discordId ?? '',
    nationality: r.nationality ?? '',
    origin: r.origin ?? '',
    residencePermitNo: permitSuffix(r.residencePermitNo),
    entryDate: r.entryDate ? r.entryDate.slice(0, 10) : todayTaipei(),
    exitDate: r.exitDate ? r.exitDate.slice(0, 10) : '',
    status: r.status,
    note: r.note ?? '',
  };
}

function TravelerForm({
  initial,
  originalPermitNo,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  originalPermitNo?: string | null;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const set = (key: keyof FormState) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          name: form.name.trim(),
          discordHandle: form.discordHandle.trim() || null,
          discordId: form.discordId.trim() || null,
          nationality: form.nationality.trim() || null,
          origin: form.origin.trim() || null,
          residencePermitNo: (() => {
            const suffix = form.residencePermitNo.trim().toUpperCase().replace(/^VDR-D?/, '');
            if (!suffix) return null;
            // Legacy number left untouched: keep it exactly as stored.
            if (originalPermitNo && permitSuffix(originalPermitNo).toUpperCase() === suffix) {
              return originalPermitNo;
            }
            return `VDR-D${suffix}`;
          })(),
          entryDate: form.entryDate || null,
          exitDate: form.exitDate || null,
          status: form.status,
          note: form.note.trim() || null,
        });
      }}
    >
      <Field label="姓名" htmlFor="traveler-name" required>
        <input
          id="traveler-name"
          className={inputClass}
          value={form.name}
          onChange={set('name')}
          required
          maxLength={200}
          placeholder="旅客姓名"
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Discord 帳號" htmlFor="traveler-discord">
          <input
            id="traveler-discord"
            className={inputClass}
            value={form.discordHandle}
            onChange={set('discordHandle')}
            maxLength={200}
            placeholder="選填"
          />
        </Field>
        <Field label="Discord ID" htmlFor="traveler-discord-id">
          <input
            id="traveler-discord-id"
            className={inputClass}
            value={form.discordId}
            onChange={set('discordId')}
            maxLength={64}
            inputMode="numeric"
            placeholder="選填，填了對方登入即自動綁定"
          />
        </Field>
        <Field label="國籍（可多重）" htmlFor="traveler-nationality">
          <input
            id="traveler-nationality"
            className={inputClass}
            value={form.nationality}
            onChange={set('nationality')}
            maxLength={500}
            placeholder="選填，多重國籍用、分隔"
          />
        </Field>
        <Field label="出發地 / 來自國家" htmlFor="traveler-origin">
          <input
            id="traveler-origin"
            className={inputClass}
            value={form.origin}
            onChange={set('origin')}
            maxLength={200}
            placeholder="選填，這次從哪裡來"
          />
        </Field>
        <Field label="居留證號" htmlFor="traveler-residence-permit-no">
          <div className="flex items-stretch">
            <span className="flex items-center shrink-0 whitespace-nowrap rounded-l-md border border-r-0 border-line bg-white/[0.04] px-3 font-mono text-sm text-muted">
              VDR-D
            </span>
            <input
              id="traveler-residence-permit-no"
              className={cn(inputClass, 'rounded-l-none')}
              value={form.residencePermitNo}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  residencePermitNo: e.target.value.toUpperCase().replace(/^VDR-D?/, ''),
                }))
              }
              maxLength={200}
              placeholder="20260001（選填）"
            />
          </div>
          <p className="mt-1.5 text-xs text-muted">完整證號例如 VDR-D20260001，只需填後面部分。</p>
        </Field>
        <Field label="狀態" htmlFor="traveler-status">
          <select
            id="traveler-status"
            className={selectClass}
            value={form.status}
            onChange={set('status')}
          >
            <option value="已入境">已入境</option>
            <option value="已離境">已離境</option>
          </select>
        </Field>
        <Field label="入境日期" htmlFor="traveler-entry">
          <input
            id="traveler-entry"
            type="date"
            className={cn(inputClass, '[color-scheme:dark]')}
            value={form.entryDate}
            onChange={set('entryDate')}
          />
        </Field>
        <Field label="離境日期" htmlFor="traveler-exit">
          <input
            id="traveler-exit"
            type="date"
            className={cn(inputClass, '[color-scheme:dark]')}
            value={form.exitDate}
            onChange={set('exitDate')}
          />
        </Field>
      </div>
      <Field label="備註" htmlFor="traveler-note">
        <textarea
          id="traveler-note"
          className={inputClass}
          value={form.note}
          onChange={set('note')}
          rows={3}
          maxLength={2000}
          placeholder="選填"
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          取消
        </Button>
        <Button type="submit" disabled={pending || !form.name.trim()}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}


/** 專屬條碼產生器：依居留證號生成 QR Code 與 Code 128 條碼，可下載 PNG 貼到居留證上。 */
function PermitBarcodes({ record, onClose }: { record: TravelerRecord; onClose: () => void }) {
  const qrRef = useRef<HTMLCanvasElement>(null);
  const barRef = useRef<HTMLCanvasElement>(null);
  const permit = record.residencePermitNo ?? '';
  const [qrContent, setQrContent] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  useEffect(() => {
    adminTravelersApi.barcodeToken(record.id).then((d) => setQrContent(d.qrContent)).catch(() => setQrContent(permit));
  }, [record.id, permit]);
  useEffect(() => {
    if (!qrContent) return;
    let alive = true;
    (async () => {
      const [{ default: QRCode }, { default: JsBarcode }] = await Promise.all([
        import('qrcode'),
        import('jsbarcode'),
      ]);
      if (!alive) return;
      if (qrRef.current) {
        await QRCode.toCanvas(qrRef.current, qrContent, { width: 480, margin: 2, errorCorrectionLevel: 'Q', color: { dark: '#000000ff', light: '#00000000' } });
        qrRef.current.style.width = '176px';
        qrRef.current.style.height = '176px';
      }
      if (barRef.current) {
        JsBarcode(barRef.current, permit, { format: 'CODE128', width: 3, height: 140, fontSize: 36, margin: 16, displayValue: true, background: 'transparent', lineColor: '#000000' });
        barRef.current.style.maxWidth = '100%';
        barRef.current.style.height = 'auto';
      }
    })().catch(() => undefined);
    return () => { alive = false; };
  }, [permit, qrContent]);
  const download = (canvas: HTMLCanvasElement | null, suffix: string) => {
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${permit}-${suffix}.png`;
    a.click();
  };
  return (
    <Modal title={`專屬條碼：${record.name}`} onClose={onClose}>
      <p className="text-sm leading-relaxed text-muted">
        居留證號 <span className="font-mono text-ink">{permit}</span>。長條 Code 128 是證號本身，QR 內含防偽 Token，
        下載的是去背透明 PNG，貼到居留證上，前台「入境狀態查詢」上傳圖片即可自動辨識。
      </p>
      <div className="mt-5 flex flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2">
          <canvas ref={qrRef} className="h-44 w-44 rounded bg-white p-1" aria-label="QR Code" />
          <Button variant="outline" size="sm" onClick={() => download(qrRef.current, 'qr')}>
            <Download className="size-4" aria-hidden /> 下載 QR Code PNG
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={rotating}
            onClick={async () => {
              if (!window.confirm('換發防偽 Token 後，舊 QR Code 立刻失效，確定要換嗎？')) return;
              setRotating(true);
              try {
                const d = await adminTravelersApi.rotateBarcodeToken(record.id);
                setQrContent(d.qrContent);
              } finally {
                setRotating(false);
              }
            }}
          >
            換發防偽 Token（舊證失效）
          </Button>
        </div>
        <div className="flex w-full flex-col items-center gap-2">
          <canvas ref={barRef} className="max-w-full rounded bg-white" aria-label="Code 128 條碼" />
          <Button variant="outline" size="sm" onClick={() => download(barRef.current, 'code128')}>
            <Download className="size-4" aria-hidden /> 下載 Code 128 PNG
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function TravelersTab() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('已入境');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TravelerRecord | null>(null);
  const [deleting, setDeleting] = useState<TravelerRecord | null>(null);
  const [importing, setImporting] = useState(false);
  const [binding, setBinding] = useState<TravelerRecord | null>(null);
  const [barcodes, setBarcodes] = useState<TravelerRecord | null>(null);
  const [bindQuery, setBindQuery] = useState('');

  const list = useQuery({ queryKey: QUERY_KEY, queryFn: adminTravelersApi.list });
  const approved = useQuery({
    queryKey: ['admin', 'submissions', '已通過'],
    queryFn: () => adminSubmissionsApi.list('已通過'),
    enabled: importing,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const fail = (error: unknown) => setNotice({ kind: 'error', text: errorMessage(error) });

  const create = useMutation({
    mutationFn: adminTravelersApi.create,
    onSuccess: () => {
      setCreating(false);
      setNotice({ kind: 'success', text: '旅客檔案已加入歸檔。' });
      void invalidate();
    },
    onError: fail,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      adminTravelersApi.update(id, body),
    onSuccess: () => {
      setEditing(null);
      setNotice({ kind: 'success', text: '旅客檔案已更新。' });
      void invalidate();
    },
    onError: fail,
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      adminTravelersApi.setStatus(id, status),
    onSuccess: (_data, vars) => {
      setNotice({
        kind: 'success',
        text: vars.status === '已離境' ? '已標記離境。' : '已標記重新入境。',
      });
      void invalidate();
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: adminTravelersApi.remove,
    onSuccess: () => {
      setDeleting(null);
      setNotice({ kind: 'success', text: '旅客檔案已刪除。' });
      void invalidate();
    },
    onError: fail,
  });
  const bindable = useQuery({
    queryKey: ['admin', 'travelers', 'bindable-users'],
    queryFn: adminTravelersApi.bindableUsers,
    enabled: Boolean(binding),
  });
  const bind = useMutation({
    mutationFn: ({ id, userId }: { id: string; userId: string }) =>
      adminTravelersApi.bind(id, userId),
    onSuccess: () => {
      setBinding(null);
      setNotice({ kind: 'success', text: '已綁定 Discord 帳號。' });
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'travelers', 'bindable-users'] });
    },
    onError: fail,
  });
  const unbind = useMutation({
    mutationFn: adminTravelersApi.unbind,
    onSuccess: () => {
      setNotice({ kind: 'success', text: '已解除帳號綁定。' });
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'travelers', 'bindable-users'] });
    },
    onError: fail,
  });
  const importSubmission = useMutation({
    mutationFn: adminTravelersApi.importSubmission,
    onSuccess: () => {
      setNotice({ kind: 'success', text: '已從居留證申請轉入歸檔。' });
      void invalidate();
    },
    onError: fail,
  });

  const records = useMemo(() => list.data ?? [], [list.data]);
  const counts = useMemo(
    () => ({
      全部: records.length,
      已入境: records.filter((r) => r.status === '已入境').length,
      已離境: records.filter((r) => r.status === '已離境').length,
    }),
    [records],
  );
  const visible = records.filter((r) => {
    if (filter !== '全部' && r.status !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [r.name, r.discordHandle, r.nationality, r.origin, r.residencePermitNo]
      .filter(Boolean)
      .some((v) => (v as string).toLowerCase().includes(q));
  });
  const importable = (approved.data ?? []).filter((s) => s.formSlug === 'residency');
  const importedIds = new Set(records.map((r) => r.sourceSubmissionId).filter(Boolean));

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full">
          <h2 className="font-heading text-2xl font-bold">入境旅客歸檔</h2>
          <p className="mt-1 text-sm text-muted">
            僅管理員可見。目前已入境 {counts.已入境} 人、已離境 {counts.已離境} 人。
          </p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap">
          <Button variant="outline" className="w-full sm:w-auto" onClick={() => setImporting(true)}>
            <Stamp className="size-4" aria-hidden />
            從居留證申請轉入
          </Button>
          <Button className="w-full sm:w-auto" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            手動新增旅客
          </Button>
        </div>
      </div>

      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="旅客狀態篩選">
          {(['全部', '已入境', '已離境'] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-md px-3.5 py-2 text-sm font-medium transition-colors',
                filter === f
                  ? 'bg-[#1d2427] text-ink shadow-[inset_0_0_0_1px_rgba(94,232,221,0.25)]'
                  : 'text-muted hover:bg-white/5 hover:text-ink',
              )}
            >
              {f}（{counts[f]}）
            </button>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            className={cn(inputClass, 'py-2.5 pl-9')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋姓名、Discord、國籍或居留證號"
            aria-label="搜尋旅客"
          />
        </div>
      </div>

      {list.isPending ? (
        <Card className="flex items-center justify-center gap-2 px-6 py-14 text-muted">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          載入歸檔中…
        </Card>
      ) : list.isError ? (
        <ErrorNote message={errorMessage(list.error)} />
      ) : visible.length === 0 ? (
        <Card className="px-6 py-14 text-center text-muted">
          {records.length === 0
            ? '歸檔目前是空的。按「手動新增旅客」加入第一筆，或從已通過的居留證申請轉入。'
            : '沒有符合篩選的旅客。'}
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((r) => (
            <Card key={r.id} className="min-w-0 max-w-full overflow-hidden px-4 py-4 sm:px-5">
              <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 max-w-full">
                  <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
                    <span className="break-all">{r.name}</span>
                    <Badge variant={r.status === '已入境' ? 'default' : 'secondary'}>
                      {r.status}
                    </Badge>
                    {r.source === 'submission' ? (
                      <Badge variant="secondary">居留證申請轉入</Badge>
                    ) : null}
                  </p>
                  <p className="mt-1.5 break-words text-sm leading-relaxed text-muted">
                    入境 {dateLabel(r.entryDate)}
                    {r.exitDate ? ` · 離境 ${dateLabel(r.exitDate)}` : ''}
                    {r.nationality ? ` · 國籍：${r.nationality}` : ''}{r.origin ? ` · 出發地：${r.origin}` : ''}
                    {r.discordHandle ? ` · Discord：${r.discordHandle}` : ''}
                    {r.residencePermitNo ? ` · 居留證號：${r.residencePermitNo}` : ''}
                  </p>
                  <p className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 break-all text-sm text-muted">
                    {r.boundUser ? (
                      <>
                        {avatarUrl(r.boundUser) ? (
                          <img
                            src={avatarUrl(r.boundUser) as string}
                            alt=""
                            className="size-5 shrink-0 rounded-full"
                          />
                        ) : null}
                        已綁定帳號：{r.boundUser.discordName}
                      </>
                    ) : (
                      r.discordId ? `已預綁 Discord ID ${r.discordId}，對方登入官網即自動綁定` : '尚未綁定官網帳號'
                    )}
                  </p>
                  {r.note ? (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">
                      {r.note}
                    </p>
                  ) : null}
                </div>
                <div className="grid w-full grid-cols-2 gap-1.5 lg:flex lg:w-auto lg:shrink-0 lg:flex-wrap lg:justify-end">
                  {r.status === '已入境' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      disabled={setStatus.isPending}
                      onClick={() => setStatus.mutate({ id: r.id, status: '已離境' })}
                    >
                      <LogOut className="size-4" aria-hidden />
                      標記離境
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      disabled={setStatus.isPending}
                      onClick={() => setStatus.mutate({ id: r.id, status: '已入境' })}
                    >
                      <LogIn className="size-4" aria-hidden />
                      重新入境
                    </Button>
                  )}
                  {r.boundUser ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      disabled={unbind.isPending}
                      onClick={() => unbind.mutate(r.id)}
                    >
                      <Unlink className="size-4" aria-hidden />
                      解除綁定
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      onClick={() => {
                        setBindQuery('');
                        setBinding(r);
                      }}
                    >
                      <Link2 className="size-4" aria-hidden />
                      綁定帳號
                    </Button>
                  )}
                  {r.residencePermitNo ? (
                    <Button variant="outline" size="sm" className="w-full lg:w-auto" onClick={() => setBarcodes(r)}>
                      <Barcode className="size-4" aria-hidden />
                      專屬條碼
                    </Button>
                  ) : null}
                  <Button variant="outline" size="sm" className="w-full lg:w-auto" onClick={() => setEditing(r)}>
                    <Pencil className="size-4" aria-hidden />
                    編輯
                  </Button>
                  <Button variant="outline" size="sm" className="w-full lg:w-auto" onClick={() => setDeleting(r)}>
                    <Trash2 className="size-4" aria-hidden />
                    刪除
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {barcodes ? <PermitBarcodes record={barcodes} onClose={() => setBarcodes(null)} /> : null}
      {creating ? (
        <Modal title="手動新增旅客" onClose={() => setCreating(false)}>
          <TravelerForm
            initial={emptyForm()}
            submitLabel="加入歸檔"
            pending={create.isPending}
            onSubmit={(body) => create.mutate(body)}
            onCancel={() => setCreating(false)}
          />
        </Modal>
      ) : null}

      {editing ? (
        <Modal title={`編輯旅客：${editing.name}`} onClose={() => setEditing(null)}>
          <TravelerForm
            initial={formFromRecord(editing)}
            originalPermitNo={editing.residencePermitNo}
            submitLabel="儲存變更"
            pending={update.isPending}
            onSubmit={(body) => update.mutate({ id: editing.id, body })}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      ) : null}

      {deleting ? (
        <Modal title="刪除旅客檔案" onClose={() => setDeleting(null)}>
          <p className="text-base leading-relaxed">
            確定要刪除「{deleting.name}」的旅客檔案嗎？刪除後無法復原。
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={remove.isPending}>
              取消
            </Button>
            <Button
              disabled={remove.isPending}
              onClick={() => remove.mutate(deleting.id)}
              className="bg-red-500/90 text-white hover:bg-red-500"
            >
              {remove.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              確定刪除
            </Button>
          </div>
        </Modal>
      ) : null}

      {binding ? (
        <Modal title={`綁定帳號：${binding.name}`} onClose={() => setBinding(null)}>
          <p className="text-sm leading-relaxed text-muted">
            選擇這位旅客在官網登入過的 Discord 帳號。綁定後，他登入官網即可在「入境狀態查詢」看到自己的檔案。一個帳號只能綁一筆旅客。
          </p>
          <input
            className={cn(inputClass, 'mt-4')}
            value={bindQuery}
            onChange={(e) => setBindQuery(e.target.value)}
            placeholder="搜尋 Discord 名稱"
            aria-label="搜尋可綁定帳號"
          />
          <div className="mt-4 flex max-h-[50vh] flex-col gap-2.5 overflow-y-auto">
            {bindable.isPending ? (
              <p className="flex items-center gap-2 text-muted">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                載入帳號中…
              </p>
            ) : bindable.isError ? (
              <ErrorNote message={errorMessage(bindable.error)} />
            ) : (bindable.data ?? []).filter((u) =>
                u.discordName.toLowerCase().includes(bindQuery.trim().toLowerCase()),
              ).length === 0 ? (
              <p className="text-muted">沒有符合的帳號。對方需先用 Discord 登入過官網一次。</p>
            ) : (
              (bindable.data ?? [])
                .filter((u) =>
                  u.discordName.toLowerCase().includes(bindQuery.trim().toLowerCase()),
                )
                .map((u) => {
                  const taken = Boolean(u.travelerRecord);
                  return (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded border border-line px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {avatarUrl(u) ? (
                          <img src={avatarUrl(u) as string} alt="" className="size-8 rounded-full" />
                        ) : null}
                        <div className="min-w-0">
                          <p className="break-all font-semibold">{u.discordName}</p>
                          {taken ? (
                            <p className="text-sm text-muted">
                              已綁定旅客「{u.travelerRecord?.name}」
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={taken ? 'outline' : 'default'}
                        disabled={taken || bind.isPending}
                        onClick={() => bind.mutate({ id: binding.id, userId: u.id })}
                      >
                        {taken ? '已被綁定' : '綁定'}
                      </Button>
                    </div>
                  );
                })
            )}
          </div>
        </Modal>
      ) : null}

      {importing ? (
        <Modal title="從已通過居留證申請轉入" onClose={() => setImporting(false)}>
          {approved.isPending ? (
            <p className="flex items-center gap-2 text-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              載入已通過申請中…
            </p>
          ) : approved.isError ? (
            <ErrorNote message={errorMessage(approved.error)} />
          ) : importable.length === 0 ? (
            <p className="text-muted">目前沒有已通過的居留證申請可以轉入。</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {importable.map((s) => {
                const done = importedIds.has(s.id);
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-line px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="break-all font-semibold">{s.applicantName}</p>
                      <p className="text-sm text-muted">
                        Discord：{s.discordHandle} · 申請於 {dateLabel(s.createdAt)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={done ? 'outline' : 'default'}
                      disabled={done || importSubmission.isPending}
                      onClick={() => importSubmission.mutate(s.id)}
                    >
                      {done ? '已轉入' : '轉入歸檔'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
