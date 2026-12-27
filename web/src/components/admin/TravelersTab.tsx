import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, LogIn, LogOut, Pencil, Plus, Search, Stamp, Trash2 } from 'lucide-react';
import { adminSubmissionsApi, adminTravelersApi, errorMessage } from '../../lib/api';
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
  residencePermitNo: '',
  entryDate: todayTaipei(),
  exitDate: '',
  status: '已入境',
  note: '',
});

function formFromRecord(r: TravelerRecord): FormState {
  return {
    name: r.name,
    discordHandle: r.discordHandle ?? '',
    discordId: r.discordId ?? '',
    nationality: r.nationality ?? '',
    residencePermitNo: r.residencePermitNo ?? '',
    entryDate: r.entryDate ? r.entryDate.slice(0, 10) : todayTaipei(),
    exitDate: r.exitDate ? r.exitDate.slice(0, 10) : '',
    status: r.status,
    note: r.note ?? '',
  };
}

function TravelerForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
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
          residencePermitNo: form.residencePermitNo.trim() || null,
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
            placeholder="選填"
          />
        </Field>
        <Field label="國籍 / 來自國家" htmlFor="traveler-nationality">
          <input
            id="traveler-nationality"
            className={inputClass}
            value={form.nationality}
            onChange={set('nationality')}
            maxLength={200}
            placeholder="選填"
          />
        </Field>
        <Field label="居留證號" htmlFor="traveler-residence-permit-no">
          <input
            id="traveler-residence-permit-no"
            className={inputClass}
            value={form.residencePermitNo}
            onChange={set('residencePermitNo')}
            maxLength={200}
            placeholder="選填，自由填寫"
          />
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

export function TravelersTab() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('已入境');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TravelerRecord | null>(null);
  const [deleting, setDeleting] = useState<TravelerRecord | null>(null);
  const [importing, setImporting] = useState(false);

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
    return [r.name, r.discordHandle, r.nationality, r.residencePermitNo]
      .filter(Boolean)
      .some((v) => (v as string).toLowerCase().includes(q));
  });
  const importable = (approved.data ?? []).filter((s) => s.formSlug === 'residency');
  const importedIds = new Set(records.map((r) => r.sourceSubmissionId).filter(Boolean));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">入境旅客歸檔</h2>
          <p className="mt-1 text-sm text-muted">
            僅管理員可見。目前已入境 {counts.已入境} 人、已離境 {counts.已離境} 人。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setImporting(true)}>
            <Stamp className="size-4" aria-hidden />
            從居留證申請轉入
          </Button>
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            手動新增旅客
          </Button>
        </div>
      </div>

      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex gap-1.5" role="tablist" aria-label="旅客狀態篩選">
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
        <div className="relative flex-1">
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
            <Card key={r.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
                    <span className="break-all">{r.name}</span>
                    <Badge variant={r.status === '已入境' ? 'default' : 'secondary'}>
                      {r.status}
                    </Badge>
                    {r.source === 'submission' ? (
                      <Badge variant="secondary">居留證申請轉入</Badge>
                    ) : null}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    入境 {dateLabel(r.entryDate)}
                    {r.exitDate ? ` · 離境 ${dateLabel(r.exitDate)}` : ''}
                    {r.nationality ? ` · ${r.nationality}` : ''}
                    {r.discordHandle ? ` · Discord：${r.discordHandle}` : ''}
                    {r.residencePermitNo ? ` · 居留證號：${r.residencePermitNo}` : ''}
                  </p>
                  {r.note ? (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">
                      {r.note}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {r.status === '已入境' ? (
                    <Button
                      variant="outline"
                      size="sm"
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
                      disabled={setStatus.isPending}
                      onClick={() => setStatus.mutate({ id: r.id, status: '已入境' })}
                    >
                      <LogIn className="size-4" aria-hidden />
                      重新入境
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setEditing(r)}>
                    <Pencil className="size-4" aria-hidden />
                    編輯
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setDeleting(r)}>
                    <Trash2 className="size-4" aria-hidden />
                    刪除
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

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
