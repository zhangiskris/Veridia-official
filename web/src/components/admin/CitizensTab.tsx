import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Barcode, Dices, Download, Link2, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Unlink,
} from 'lucide-react';
import { adminCitizensApi, avatarUrl, errorMessage } from '../../lib/api';
import type { CitizenRecord } from '../../lib/types';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorNote, Field, Modal, NoticeBanner, inputClass, type Notice } from './fields';

/** 國民資料歸檔：管理員專屬。身分證號 VDR-C + 9 碼固定號碼，
 *  護照號純隨機 9 碼（MRZ 用）可換發，舊號作廢保留歷史。
 *  身分證與護照各有 QR 防偽 Token。 */

const QUERY_KEY = ['admin', 'citizens'] as const;

function dateLabel(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function currentPassport(r: CitizenRecord) {
  return r.passports.find((p) => p.status === '有效') ?? null;
}

interface FormState {
  name: string;
  discordHandle: string;
  discordId: string;
  nationality: string;
  note: string;
  idCardSuffix: string;
  passportNo: string;
}

const emptyForm = (): FormState => ({
  name: '',
  discordHandle: '',
  discordId: '',
  nationality: '',
  note: '',
  idCardSuffix: '',
  passportNo: '',
});

function formFromRecord(r: CitizenRecord): FormState {
  return {
    name: r.name,
    discordHandle: r.discordHandle ?? '',
    discordId: r.discordId ?? '',
    nationality: r.nationality ?? '',
    note: r.note ?? '',
    idCardSuffix: r.idCardNo ? r.idCardNo.replace(/^VDR-C/, '') : '',
    passportNo: currentPassport(r)?.passportNo ?? '',
  };
}

function CitizenForm({
  initial,
  isEdit,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  isEdit: boolean;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const [generating, setGenerating] = useState<string | null>(null);
  const set = (key: keyof FormState) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const generate = async (kind: 'id' | 'passport') => {
    setGenerating(kind);
    try {
      const d = await adminCitizensApi.generateNumber(kind);
      setForm((f) =>
        kind === 'id'
          ? { ...f, idCardSuffix: d.number.replace(/^VDR-C/, '') }
          : { ...f, passportNo: d.number },
      );
    } catch {
      /* generation failure leaves the field for manual entry */
    } finally {
      setGenerating(null);
    }
  };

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
          note: form.note.trim() || null,
          idCardNo: form.idCardSuffix.trim() ? `VDR-C${form.idCardSuffix.trim()}` : null,
          ...(isEdit
            ? {}
            : { passportNo: form.passportNo.trim() || null }),
        });
      }}
    >
      <Field label="姓名" htmlFor="citizen-name" required>
        <input
          id="citizen-name"
          className={inputClass}
          value={form.name}
          onChange={set('name')}
          required
          maxLength={200}
          placeholder="國民姓名"
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Discord 帳號" htmlFor="citizen-discord">
          <input
            id="citizen-discord"
            className={inputClass}
            value={form.discordHandle}
            onChange={set('discordHandle')}
            maxLength={200}
            placeholder="選填"
          />
        </Field>
        <Field label="Discord ID" htmlFor="citizen-discord-id">
          <input
            id="citizen-discord-id"
            className={inputClass}
            value={form.discordId}
            onChange={set('discordId')}
            maxLength={64}
            inputMode="numeric"
            placeholder="選填，填了對方登入即自動綁定"
          />
        </Field>
        <Field label="國籍（可多重）" htmlFor="citizen-nationality">
          <input
            id="citizen-nationality"
            className={inputClass}
            value={form.nationality}
            onChange={set('nationality')}
            maxLength={500}
            placeholder="選填，多重國籍用、分隔"
          />
        </Field>
        <Field label="身分證號" htmlFor="citizen-id-card">
          <div className="flex items-stretch gap-2">
            <div className="flex min-w-0 flex-1 items-stretch">
              <span className="flex shrink-0 items-center whitespace-nowrap rounded-l-md border border-r-0 border-line bg-white/[0.04] px-3 font-mono text-sm text-muted">
                VDR-C
              </span>
              <input
                id="citizen-id-card"
                className={cn(inputClass, 'min-w-0 rounded-l-none font-mono')}
                value={form.idCardSuffix}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    idCardSuffix: e.target.value.replace(/\D/g, '').slice(0, 9),
                  }))
                }
                inputMode="numeric"
                maxLength={9}
                placeholder="9 碼數字"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              disabled={generating !== null}
              onClick={() => void generate('id')}
            >
              {generating === 'id' ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Dices className="size-4" aria-hidden />
              )}
              隨機生成
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-muted">固定號碼，生成後原則上不變；留空可之後再補。</p>
        </Field>
        {!isEdit ? (
          <Field label="護照號碼" htmlFor="citizen-passport">
            <div className="flex items-stretch gap-2">
              <input
                id="citizen-passport"
                className={cn(inputClass, 'min-w-0 flex-1 font-mono')}
                value={form.passportNo}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    passportNo: e.target.value.replace(/\D/g, '').slice(0, 9),
                  }))
                }
                inputMode="numeric"
                maxLength={9}
                placeholder="9 碼數字（選填）"
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                disabled={generating !== null}
                onClick={() => void generate('passport')}
              >
                {generating === 'passport' ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Dices className="size-4" aria-hidden />
                )}
                隨機生成
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-muted">純 9 碼數字，直接填進 MRZ 護照號碼欄位。</p>
          </Field>
        ) : null}
      </div>
      <Field label="備註" htmlFor="citizen-note">
        <textarea
          id="citizen-note"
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

/** 專屬條碼：身分證 / 護照 QR（含防偽 Token）+ Code 128，去背透明 PNG。 */
function CitizenBarcodes({
  record,
  kind,
  onClose,
}: {
  record: CitizenRecord;
  kind: 'id' | 'passport';
  onClose: () => void;
}) {
  const qrRef = useRef<HTMLCanvasElement>(null);
  const barRef = useRef<HTMLCanvasElement>(null);
  const number =
    kind === 'id' ? record.idCardNo ?? '' : currentPassport(record)?.passportNo ?? '';
  const label = kind === 'id' ? '身分證' : '護照';
  const [qrContent, setQrContent] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  useEffect(() => {
    adminCitizensApi
      .barcodeToken(record.id, kind)
      .then((d) => setQrContent(d.qrContent))
      .catch(() => setQrContent(number));
  }, [record.id, kind, number]);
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
        await QRCode.toCanvas(qrRef.current, qrContent, {
          width: 480,
          margin: 2,
          errorCorrectionLevel: 'Q',
          color: { dark: '#000000ff', light: '#00000000' },
        });
        qrRef.current.style.width = '176px';
        qrRef.current.style.height = '176px';
      }
      if (barRef.current) {
        JsBarcode(barRef.current, number, {
          format: 'CODE128',
          width: 3,
          height: 140,
          fontSize: 36,
          margin: 16,
          displayValue: true,
          background: 'transparent',
          lineColor: '#000000',
        });
        barRef.current.style.maxWidth = '100%';
        barRef.current.style.height = 'auto';
      }
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [number, qrContent]);
  const download = (canvas: HTMLCanvasElement | null, suffix: string) => {
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${number}-${suffix}.png`;
    a.click();
  };
  return (
    <Modal title={`${label}專屬條碼：${record.name}`} onClose={onClose}>
      <p className="text-sm leading-relaxed text-muted">
        {label}號 <span className="font-mono text-ink">{number}</span>。長條 Code 128 是號碼本身，
        QR 內含防偽 Token，下載的是去背透明 PNG，貼到證件上，前台「國民證件查驗」上傳圖片即可自動辨識。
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
                const d = await adminCitizensApi.rotateBarcodeToken(record.id, kind);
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

export function CitizensTab() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CitizenRecord | null>(null);
  const [deleting, setDeleting] = useState<CitizenRecord | null>(null);
  const [binding, setBinding] = useState<CitizenRecord | null>(null);
  const [barcodes, setBarcodes] = useState<{ record: CitizenRecord; kind: 'id' | 'passport' } | null>(null);
  const [reissuing, setReissuing] = useState<CitizenRecord | null>(null);
  const [bindQuery, setBindQuery] = useState('');

  const list = useQuery({ queryKey: QUERY_KEY, queryFn: adminCitizensApi.list });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const fail = (error: unknown) => setNotice({ kind: 'error', text: errorMessage(error) });

  const create = useMutation({
    mutationFn: adminCitizensApi.create,
    onSuccess: () => {
      setCreating(false);
      setNotice({ kind: 'success', text: '國民檔案已加入歸檔。' });
      void invalidate();
    },
    onError: fail,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      adminCitizensApi.update(id, body),
    onSuccess: () => {
      setEditing(null);
      setNotice({ kind: 'success', text: '國民檔案已更新。' });
      void invalidate();
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: adminCitizensApi.remove,
    onSuccess: () => {
      setDeleting(null);
      setNotice({ kind: 'success', text: '國民檔案已刪除。' });
      void invalidate();
    },
    onError: fail,
  });
  const reissue = useMutation({
    mutationFn: (id: string) => adminCitizensApi.reissuePassport(id),
    onSuccess: (data) => {
      setReissuing(null);
      const fresh = currentPassport(data);
      setNotice({
        kind: 'success',
        text: `護照已換發，新號碼 ${fresh?.passportNo ?? ''}，舊號已作廢。`,
      });
      void invalidate();
    },
    onError: fail,
  });
  const setDocStatus = useMutation({
    mutationFn: ({ id, kind, status, passportId }: { id: string; kind: 'id' | 'passport'; status: string; passportId?: string }) =>
      kind === 'id'
        ? adminCitizensApi.setIdCardStatus(id, status)
        : adminCitizensApi.setPassportStatus(id, status, passportId),
    onSuccess: (_data, vars) => {
      setNotice({
        kind: 'success',
        text: `${vars.kind === 'id' ? '身分證' : '護照'}已設為${vars.status === '有效' ? '有效' : '無效（已作廢）'}。`,
      });
      void invalidate();
    },
    onError: fail,
  });
  const bindable = useQuery({
    queryKey: ['admin', 'citizens', 'bindable-users'],
    queryFn: adminCitizensApi.bindableUsers,
    enabled: Boolean(binding),
  });
  const bind = useMutation({
    mutationFn: ({ id, userId }: { id: string; userId: string }) =>
      adminCitizensApi.bind(id, userId),
    onSuccess: () => {
      setBinding(null);
      setNotice({ kind: 'success', text: '已綁定 Discord 帳號。' });
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'citizens', 'bindable-users'] });
    },
    onError: fail,
  });
  const unbind = useMutation({
    mutationFn: adminCitizensApi.unbind,
    onSuccess: () => {
      setNotice({ kind: 'success', text: '已解除帳號綁定。' });
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'citizens', 'bindable-users'] });
    },
    onError: fail,
  });

  const records = useMemo(() => list.data ?? [], [list.data]);
  const visible = records.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [
      r.name,
      r.discordHandle,
      r.discordId,
      r.nationality,
      r.idCardNo,
      ...r.passports.map((p) => p.passportNo),
    ]
      .filter(Boolean)
      .some((v) => (v as string).toLowerCase().includes(q));
  });

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full">
          <h2 className="font-heading text-2xl font-bold">國民資料歸檔</h2>
          <p className="mt-1 text-sm text-muted">
            僅管理員可見。目前歸檔國民 {records.length} 人。身分證號 VDR-C + 9 碼，護照號隨機 9 碼可換發。
          </p>
        </div>
        <Button className="w-full sm:w-auto" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden />
          新增國民
        </Button>
      </div>

      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <div className="relative min-w-0">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          className={cn(inputClass, 'py-2.5 pl-9')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜尋姓名、Discord、身分證號或護照號"
          aria-label="搜尋國民"
        />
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
            ? '歸檔目前是空的。按「新增國民」加入第一筆。'
            : '沒有符合搜尋的國民。'}
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((r) => {
            const passport = currentPassport(r);
            const revoked = r.passports.filter((p) => p.status === '已作廢');
            return (
              <Card key={r.id} className="min-w-0 max-w-full overflow-hidden px-4 py-4 sm:px-5">
                <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 max-w-full">
                    <p className="flex flex-wrap items-center gap-2 font-heading text-lg font-bold">
                      <span className="break-all">{r.name}</span>
                      {r.idCardNo ? <Badge variant={r.idCardStatus === '已作廢' ? 'secondary' : 'default'}>身分證 {r.idCardNo}{r.idCardStatus === '已作廢' ? '（已作廢）' : ''}</Badge> : null}
                      {passport ? (
                        <Badge variant="secondary">護照 {passport.passportNo}（有效）</Badge>
                      ) : r.passports.length > 0 ? (
                        <Badge variant="secondary">護照已作廢</Badge>
                      ) : (
                        <Badge variant="secondary">未核發護照</Badge>
                      )}
                    </p>
                    <p className="mt-1.5 break-words text-sm leading-relaxed text-muted">
                      建立 {dateLabel(r.createdAt)} · 更新 {dateLabel(r.updatedAt)}
                      {r.nationality ? ` · 國籍：${r.nationality}` : ''}
                      {r.discordHandle ? ` · Discord：${r.discordHandle}` : ''}
                      {passport ? ` · 護照核發 ${dateLabel(passport.issuedAt)}` : ''}
                    </p>
                    {revoked.length > 0 ? (
                      <p className="mt-1 break-words text-sm text-muted">
                        已作廢護照：{revoked.map((p) => p.passportNo).join('、')}
                      </p>
                    ) : null}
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
                      ) : r.discordId ? (
                        `已預綁 Discord ID ${r.discordId}，對方登入官網即自動綁定`
                      ) : (
                        '尚未綁定官網帳號'
                      )}
                    </p>
                    {r.note ? (
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{r.note}</p>
                    ) : null}
                  </div>
                  <div className="grid w-full grid-cols-2 gap-1.5 lg:flex lg:w-auto lg:shrink-0 lg:flex-wrap lg:justify-end">
                    {r.idCardNo ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full lg:w-auto"
                        onClick={() => setBarcodes({ record: r, kind: 'id' })}
                      >
                        <Barcode className="size-4" aria-hidden />
                        身分證條碼
                      </Button>
                    ) : null}
                    {passport ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full lg:w-auto"
                        onClick={() => setBarcodes({ record: r, kind: 'passport' })}
                      >
                        <Barcode className="size-4" aria-hidden />
                        護照條碼
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      onClick={() => setReissuing(r)}
                    >
                      <RefreshCw className="size-4" aria-hidden />
                      {passport ? '換發護照' : '核發護照'}
                    </Button>
                    {r.idCardNo ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full lg:w-auto"
                        disabled={setDocStatus.isPending}
                        onClick={() =>
                          setDocStatus.mutate({
                            id: r.id,
                            kind: 'id',
                            status: r.idCardStatus === '已作廢' ? '有效' : '已作廢',
                          })
                        }
                      >
                        {r.idCardStatus === '已作廢' ? '身分證恢復有效' : '身分證設為無效'}
                      </Button>
                    ) : null}
                    {passport ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full lg:w-auto"
                        disabled={setDocStatus.isPending}
                        onClick={() =>
                          setDocStatus.mutate({ id: r.id, kind: 'passport', status: '已作廢', passportId: passport.id })
                        }
                      >
                        護照設為無效
                      </Button>
                    ) : revoked[0] ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full lg:w-auto"
                        disabled={setDocStatus.isPending}
                        onClick={() =>
                          setDocStatus.mutate({ id: r.id, kind: 'passport', status: '有效', passportId: revoked[0].id })
                        }
                      >
                        護照恢復有效
                      </Button>
                    ) : null}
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
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      onClick={() => setEditing(r)}
                    >
                      <Pencil className="size-4" aria-hidden />
                      編輯
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full lg:w-auto"
                      onClick={() => setDeleting(r)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                      刪除
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {barcodes ? (
        <CitizenBarcodes
          record={barcodes.record}
          kind={barcodes.kind}
          onClose={() => setBarcodes(null)}
        />
      ) : null}

      {creating ? (
        <Modal title="新增國民" onClose={() => setCreating(false)}>
          <CitizenForm
            initial={emptyForm()}
            isEdit={false}
            submitLabel="加入歸檔"
            pending={create.isPending}
            onSubmit={(body) => create.mutate(body)}
            onCancel={() => setCreating(false)}
          />
        </Modal>
      ) : null}

      {editing ? (
        <Modal title={`編輯國民：${editing.name}`} onClose={() => setEditing(null)}>
          <CitizenForm
            initial={formFromRecord(editing)}
            isEdit
            submitLabel="儲存變更"
            pending={update.isPending}
            onSubmit={(body) => update.mutate({ id: editing.id, body })}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      ) : null}

      {reissuing ? (
        <Modal title={`${currentPassport(reissuing) ? '換發' : '核發'}護照：${reissuing.name}`} onClose={() => setReissuing(null)}>
          <p className="text-base leading-relaxed">
            {currentPassport(reissuing)
              ? `目前護照號 ${currentPassport(reissuing)?.passportNo} 將作廢（保留歷史紀錄，查舊號會顯示已作廢），並隨機生成一組新的 9 碼護照號。舊護照上的 QR 防偽也會跟著失效。確定要換發嗎？`
              : '將隨機生成一組 9 碼護照號核發給這位國民。確定嗎？'}
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReissuing(null)} disabled={reissue.isPending}>
              取消
            </Button>
            <Button disabled={reissue.isPending} onClick={() => reissue.mutate(reissuing.id)}>
              {reissue.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              確定{currentPassport(reissuing) ? '換發' : '核發'}
            </Button>
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal title="刪除國民檔案" onClose={() => setDeleting(null)}>
          <p className="text-base leading-relaxed">
            確定要刪除「{deleting.name}」的國民檔案嗎？身分證與護照紀錄會一併刪除，無法復原。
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
            選擇這位國民在官網登入過的 Discord 帳號。一個帳號只能綁一筆國民檔案。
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
                  const taken = Boolean(u.citizenRecord);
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
                            <p className="text-sm text-muted">已綁定國民「{u.citizenRecord?.name}」</p>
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
    </div>
  );
}
