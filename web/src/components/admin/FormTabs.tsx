import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  adminFormTemplatesApi,
  adminMembersApi,
  adminSubmissionsApi,
  errorMessage,
  hasPermission,
} from '../../lib/api';
import {
  SUBMISSION_STATUSES,
  type FormField,
  type FormFieldType,
  type FormSubmission,
  type FormTemplateFull,
  type UploadedFileAnswer,
} from '../../lib/types';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorNote, Field, Modal, NoticeBanner, inputClass, selectClass, type Notice } from './fields';

/** Phase 5 form designer, Phase 6 submissions review, members & roles. */

const FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  text: '單行文字',
  textarea: '多行文字',
  select: '下拉選單',
  radio: '單選',
  checkbox: '勾選（是/否）',
  checkboxes: '複選',
  email: 'Email',
  date: '日期',
  files: '檔案上傳',
};

/* ------------------------------ form designer ------------------------------ */

interface TemplateForm {
  title: string;
  slug: string;
  english: string;
  category: string;
  description: string;
  intro: string;
  nameField: string;
  discordField: string;
  published: boolean;
  sortOrder: string;
  fields: FormField[];
}

const emptyTemplate: TemplateForm = {
  title: '', slug: '', english: '', category: '', description: '', intro: '',
  nameField: '申請人姓名', discordField: 'Discord 帳號',
  published: false, sortOrder: '0', fields: [],
};

export function FormDesignerTab() {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['admin', 'forms'],
    queryFn: adminFormTemplatesApi.list,
    retry: false,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TemplateForm | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<FormTemplateFull | null>(null);
  const [confirmTitle, setConfirmTitle] = useState('');

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'forms'] });
    void queryClient.invalidateQueries({ queryKey: ['forms'] });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const body: Record<string, unknown> = {
        title: form.title,
        slug: form.slug,
        english: form.english || null,
        category: form.category || null,
        description: form.description || null,
        intro: form.intro || null,
        nameField: form.nameField || null,
        discordField: form.discordField || null,
        published: form.published,
        standalone: true,
        sortOrder: Number(form.sortOrder) || 0,
        fields: form.fields.map((f) => ({
          key: f.key,
          label: f.label,
          type: f.type,
          required: Boolean(f.required),
          ...(f.placeholder ? { placeholder: f.placeholder } : {}),
          ...(f.helpText ? { helpText: f.helpText } : {}),
          ...(f.type === 'files' && f.maxFiles ? { maxFiles: f.maxFiles } : {}),
          ...(['select', 'radio', 'checkboxes'].includes(f.type)
            ? { options: (f.options ?? []).map((o) => (typeof o === 'string' ? o : o.value)) }
            : {}),
        })),
      };
      if (editingId) await adminFormTemplatesApi.update(editingId, body);
      else await adminFormTemplatesApi.create(body);
    },
    onSuccess: () => {
      setNotice({ kind: 'success', text: editingId ? '表單已儲存。' : '表單已建立。' });
      setForm(null);
      setEditingId(null);
      invalidate();
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  const remove = useMutation({
    mutationFn: (template: FormTemplateFull) =>
      (template._count?.submissions ?? 0) > 0
        ? adminFormTemplatesApi.forceRemove(String(template.id), confirmTitle)
        : adminFormTemplatesApi.remove(String(template.id)),
    onSuccess: (_data, template) => {
      const count = template._count?.submissions ?? 0;
      setNotice({
        kind: 'success',
        text: count > 0 ? `表單已強制刪除，一併刪除了 ${count} 筆申請。` : '表單已刪除。',
      });
      setDeletingTemplate(null);
      setConfirmTitle('');
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'submissions'] });
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  function startEdit(template: FormTemplateFull) {
    setEditingId(String(template.id));
    setForm({
      title: template.title ?? '',
      slug: template.slug,
      english: template.english ?? '',
      category: template.category ?? '',
      description: template.description ?? '',
      intro: template.intro ?? '',
      nameField: template.nameField ?? '申請人姓名',
      discordField: template.discordField ?? 'Discord 帳號',
      published: Boolean(template.published),
      sortOrder: String(template.sortOrder ?? 0),
      fields: (template.fields ?? []).map((f) => ({
        ...f,
        key: f.key ?? f.name ?? '',
        options: (f.options ?? []).map((o) => (typeof o === 'string' ? o : o.value)),
      })),
    });
  }

  const updateField = (index: number, patch: Partial<FormField>) => {
    if (!form) return;
    setForm({ ...form, fields: form.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  };

  return (
    <div className="flex flex-col gap-4">
      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {list.isPending ? '載入中…' : `共 ${list.data?.length ?? 0} 份表單`}
        </p>
        <Button onClick={() => { setForm({ ...emptyTemplate, fields: [] }); setEditingId(null); }}>
          <Plus aria-hidden /> 新增表單
        </Button>
      </div>
      {list.isError ? <ErrorNote message={errorMessage(list.error)} /> : null}

      {form ? (
        <Modal
          title={editingId ? '編輯表單' : '新增表單'}
          onClose={() => { setForm(null); setEditingId(null); }}
        >
          {notice?.kind === 'error' ? (
            <div className="mb-4"><NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /></div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="表單名稱" required>
              <input className={inputClass} value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Slug（網址）" required hint="小寫英文、數字與連字號。">
              <input className={inputClass} value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            </Field>
            <Field label="英文名稱">
              <input className={inputClass} value={form.english}
                onChange={(e) => setForm({ ...form, english: e.target.value })} />
            </Field>
            <Field label="分類">
              <input className={inputClass} value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </Field>
            <Field label="申請人欄位名稱">
              <input className={inputClass} value={form.nameField}
                onChange={(e) => setForm({ ...form, nameField: e.target.value })} />
            </Field>
            <Field label="Discord 欄位名稱">
              <input className={inputClass} value={form.discordField}
                onChange={(e) => setForm({ ...form, discordField: e.target.value })} />
            </Field>
            <Field label="簡介" className="sm:col-span-2">
              <textarea className={inputClass} rows={2} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="填寫說明" className="sm:col-span-2">
              <textarea className={inputClass} rows={2} value={form.intro}
                onChange={(e) => setForm({ ...form, intro: e.target.value })} />
            </Field>
            <Field label="排序">
              <input className={inputClass} type="number" value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
            </Field>
            <Field label="發布">
              <label className="flex cursor-pointer items-center gap-2.5 rounded border border-line bg-bg px-3 py-2.5 text-sm">
                <input type="checkbox" className="accent-[#00f2ff]" checked={form.published}
                  onChange={(e) => setForm({ ...form, published: e.target.checked })} />
                公開此表單
              </label>
            </Field>
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <p className="text-sm font-medium">欄位設計</p>
            {form.fields.map((field, index) => (
              <div key={index} className="rounded border border-line bg-bg px-3 py-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className={inputClass} placeholder="欄位標籤" value={field.label}
                    onChange={(e) => updateField(index, { label: e.target.value })} />
                  <input className={inputClass} placeholder="key（英文開頭）" value={field.key ?? ''}
                    onChange={(e) => updateField(index, { key: e.target.value })} />
                  <select className={selectClass} value={field.type}
                    onChange={(e) => updateField(index, { type: e.target.value as FormFieldType })}>
                    {(Object.keys(FIELD_TYPE_LABELS) as FormFieldType[]).map((type) => (
                      <option key={type} value={type}>{FIELD_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded border border-line px-3 py-2.5 text-sm">
                    <input type="checkbox" className="accent-[#00f2ff]" checked={Boolean(field.required)}
                      onChange={(e) => updateField(index, { required: e.target.checked })} />
                    必填
                  </label>
                  <input className={inputClass} placeholder="提示文字 placeholder（選填）"
                    value={field.placeholder ?? ''}
                    onChange={(e) => updateField(index, { placeholder: e.target.value })} />
                  <input className={inputClass} placeholder="說明 helpText（選填）"
                    value={field.helpText ?? ''}
                    onChange={(e) => updateField(index, { helpText: e.target.value })} />
                  {field.type === 'files' ? (
                    <input className={inputClass} type="number" min={1} max={10}
                      placeholder="最多上傳張數（預設 5，上限 10）"
                      value={field.maxFiles ?? ''}
                      onChange={(e) =>
                        updateField(index, {
                          maxFiles: e.target.value
                            ? Math.min(10, Math.max(1, Number(e.target.value) || 1))
                            : undefined,
                        })
                      } />
                  ) : null}
                  {['select', 'radio', 'checkboxes'].includes(field.type) ? (
                    <textarea
                      className={cn(inputClass, 'sm:col-span-2')}
                      rows={3}
                      placeholder={'選項，一行一個'}
                      value={(field.options ?? []).map((o) => (typeof o === 'string' ? o : o.value)).join('\n')}
                      onChange={(e) =>
                        updateField(index, {
                          options: e.target.value.split('\n').map((v) => v.trim()).filter(Boolean),
                        })
                      }
                    />
                  ) : null}
                </div>
                <Button variant="ghost" size="sm" className="mt-2"
                  onClick={() => setForm({ ...form, fields: form.fields.filter((_, i) => i !== index) })}>
                  <Trash2 aria-hidden /> 刪除欄位
                </Button>
              </div>
            ))}
            <Button variant="outline" className="self-start"
              onClick={() =>
                setForm({
                  ...form,
                  fields: [...form.fields, { key: `field${form.fields.length + 1}`, label: '', type: 'text', required: false }],
                })
              }>
              <Plus aria-hidden /> 新增欄位
            </Button>
          </div>

          <div className="mt-5 flex gap-2">
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              儲存表單
            </Button>
            <Button variant="outline" onClick={() => { setForm(null); setEditingId(null); }}>取消</Button>
          </div>
        </Modal>
      ) : null}

      <div className="flex flex-col gap-2">
        {(list.data ?? []).map((template) => (
          <Card key={String(template.id)} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading font-semibold">{template.title}</p>
              <p className="truncate font-mono text-xs text-muted">
                /forms/{template.slug} · {template.fields?.length ?? 0} 欄位 ·{' '}
                {template._count?.submissions ?? 0} 申請
              </p>
            </div>
            <Badge variant="secondary">{template.published ? '已發布' : '草稿'}</Badge>
            <Button variant="ghost" size="icon" aria-label="編輯" onClick={() => startEdit(template)}>
              <Pencil aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" aria-label="刪除" disabled={remove.isPending}
              onClick={() => { setDeletingTemplate(template); setConfirmTitle(''); }}>
              <Trash2 aria-hidden />
            </Button>
          </Card>
        ))}
      </div>

      {deletingTemplate ? (
        <Modal
          title={(deletingTemplate._count?.submissions ?? 0) > 0 ? '強制刪除表單' : '刪除表單'}
          onClose={() => { if (!remove.isPending) setDeletingTemplate(null); }}
        >
          {(deletingTemplate._count?.submissions ?? 0) > 0 ? (
            <>
              <p className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm leading-relaxed text-red-200">
                此表單已有 {deletingTemplate._count?.submissions} 筆申請，
                強制刪除會一併刪除全部申請，無法復原。
              </p>
              <div className="mt-4">
                <Field
                  label={`輸入表單名稱「${deletingTemplate.title}」以確認強制刪除`}
                  required
                >
                  <input
                    className={inputClass}
                    value={confirmTitle}
                    onChange={(e) => setConfirmTitle(e.target.value)}
                    placeholder={deletingTemplate.title}
                    autoComplete="off"
                  />
                </Field>
              </div>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-muted">
              確定要刪除表單「<span className="text-ink">{deletingTemplate.title}</span>」嗎？
              此表單目前沒有申請紀錄，刪除後無法復原。
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button variant="outline" onClick={() => setDeletingTemplate(null)} disabled={remove.isPending}>
              取消
            </Button>
            <Button
              className="bg-red-500 text-white shadow-none hover:bg-red-400"
              onClick={() => remove.mutate(deletingTemplate)}
              disabled={
                remove.isPending ||
                ((deletingTemplate._count?.submissions ?? 0) > 0 &&
                  confirmTitle !== deletingTemplate.title)
              }
            >
              {remove.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
              {(deletingTemplate._count?.submissions ?? 0) > 0 ? '確定強制刪除' : '確定刪除表單'}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* ------------------------------ submissions ------------------------------ */

function answerText(value: unknown): string {
  if (value === true) return '是';
  if (Array.isArray(value)) return value.map(String).join('、');
  return String(value ?? '');
}

function formatTaipeiDateTime(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value));
}

export function SubmissionsTab() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<FormSubmission | null>(null);
  const [status, setStatus] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deleting, setDeleting] = useState<FormSubmission | null>(null);
  const [enlarged, setEnlarged] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['admin', 'submissions', statusFilter],
    queryFn: () => adminSubmissionsApi.list(statusFilter || undefined),
    retry: false,
  });

  const save = useMutation({
    mutationFn: () =>
      adminSubmissionsApi.update(selected!.id, {
        status: status || undefined,
        adminNote: adminNote.trim() ? adminNote : null,
      }),
    onSuccess: (updated) => {
      setNotice({ kind: 'success', text: '審核狀態已更新。' });
      setSelected({ ...selected!, ...updated });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'submissions'] });
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  const download = useMutation({
    mutationFn: (file: UploadedFileAnswer) =>
      adminSubmissionsApi.downloadUrl(selected!.id, file.key),
    onSuccess: ({ url }) => window.open(url, '_blank', 'noreferrer'),
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  const remove = useMutation({
    mutationFn: (item: FormSubmission) => adminSubmissionsApi.remove(item.id),
    onSuccess: (_data, item) => {
      setNotice({
        kind: 'success',
        text: `已刪除「${item.template?.title ?? item.formSlug}」的申請，申請人現在可以重新申請。`,
      });
      if (selected?.id === item.id) setSelected(null);
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'submissions'] });
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  function openDetail(item: FormSubmission) {
    setSelected(item);
    setStatus(item.status);
    setAdminNote(item.adminNote ?? '');
  }

  const fieldLabels = new Map(
    (selected?.template?.fields ?? []).map((f) => [f.key ?? f.name ?? f.label, f.label]),
  );

  return (
    <div className="flex flex-col gap-4">
      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {['', ...SUBMISSION_STATUSES].map((s) => (
          <button
            key={s || 'all'}
            onClick={() => setStatusFilter(s)}
            className={cn(
              'rounded border px-3 py-1.5 text-sm transition-colors',
              statusFilter === s
                ? 'border-neon/60 bg-neon/10 text-neon'
                : 'border-line text-muted hover:text-ink',
            )}
          >
            {s || '全部'}
          </button>
        ))}
        <span className="ml-auto text-sm text-muted">
          {list.isPending ? '載入中…' : `共 ${list.data?.length ?? 0} 筆`}
        </span>
      </div>
      {list.isError ? <ErrorNote message={errorMessage(list.error)} /> : null}

      {selected ? (
        <Card className="px-5 py-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="font-heading text-lg font-bold">
              {selected.template?.title ?? selected.formSlug}
            </p>
            <Badge>{selected.status}</Badge>
            <span className="font-mono text-xs text-muted">
              {new Date(selected.createdAt).toLocaleString('zh-TW')}
            </span>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelected(null)}>
              關閉
            </Button>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">申請人</dt>
              <dd className="mt-0.5">{selected.applicantName}</dd>
            </div>
            <div>
              <dt className="text-muted">Discord</dt>
              <dd className="mt-0.5 font-mono">{selected.discordHandle}</dd>
            </div>
            {Object.entries(selected.answers ?? {}).map(([key, value]) => (
              <div key={key} className="sm:col-span-2">
                <dt className="text-muted">{fieldLabels.get(key) ?? key}</dt>
                <dd className="mt-0.5 whitespace-pre-wrap">
                  {Array.isArray(value) && value.length > 0 &&
                  typeof value[0] === 'object' && value[0] !== null && ('key' in (value[0] as object) || 'dataUrl' in (value[0] as object)) ? (
                    <span className="flex flex-col gap-1.5">
                      {(value as (UploadedFileAnswer & { dataUrl?: string })[]).map((file) =>
                        file.dataUrl ? (
                          <span key={file.name} className="flex flex-col gap-1">
                            <button
                              type="button"
                              className="self-start"
                              title="點一下放大／縮小"
                              onClick={() =>
                                setEnlarged((prev) =>
                                  prev === file.dataUrl ? null : (file.dataUrl ?? null),
                                )
                              }
                            >
                              <img
                                src={file.dataUrl}
                                alt={file.name}
                                className={cn(
                                  'w-auto max-w-full rounded border border-line object-contain',
                                  enlarged === file.dataUrl ? 'max-h-none' : 'max-h-64',
                                )}
                              />
                            </button>
                            <span className="text-xs text-muted">{file.name}（點圖放大）</span>
                          </span>
                        ) : (
                        <button
                          key={file.key}
                          className="inline-flex items-center gap-2 self-start rounded border border-line px-3 py-1.5 text-left hover:border-neon/60 hover:text-neon"
                          disabled={download.isPending}
                          onClick={() => download.mutate(file)}
                        >
                          <Download className="size-4" aria-hidden />
                          {file.name}
                          <span className="font-mono text-xs text-muted">
                            {Math.round(file.size / 1024)} KB
                          </span>
                        </button>
                        ),
                      )}
                    </span>
                  ) : (
                    answerText(value)
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="審核狀態">
              <select className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                {SUBMISSION_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="管理員備註（申請人查詢時可見）">
              <textarea className={inputClass} rows={2} value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)} />
            </Field>
          </div>
          {selected.status === '已駁回' ? (
            <p className="mt-4 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              此申請已駁回
              {selected.reapplyAt
                ? `，將於 ${formatTaipeiDateTime(selected.reapplyAt)}（台北時間）後自動刪除，申請人屆時可再次申請。`
                : '，七天後將自動刪除，申請人屆時可再次申請。'}
              如需立即開放重新申請，可直接刪除此申請。
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => save.mutate()} disabled={save.isPending || remove.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              更新審核
            </Button>
            <Button
              variant="outline"
              className="border-red-500/50 text-red-300 hover:border-red-400 hover:text-red-200"
              onClick={() => setDeleting(selected)}
              disabled={save.isPending || remove.isPending}
            >
              <Trash2 aria-hidden /> 刪除申請
            </Button>
          </div>
        </Card>
      ) : null}

      <div className="flex flex-col gap-2">
        {(list.data ?? []).map((item) => (
          <Card key={item.id}
            className={cn('px-4 py-3 transition-colors hover:border-neon/40',
              selected?.id === item.id && 'border-neon/60')}>
            <div className="flex w-full items-center gap-3">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openDetail(item)}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-heading font-semibold">
                    {item.template?.title ?? item.formSlug} · {item.applicantName}
                  </p>
                  <p className="truncate font-mono text-xs text-muted">
                    {item.discordHandle} · {new Date(item.createdAt).toLocaleString('zh-TW')}
                    {item.status === '已駁回' && item.reapplyAt
                      ? ` · ${formatTaipeiDateTime(item.reapplyAt)} 後可再申請`
                      : ''}
                  </p>
                </div>
                <Badge variant="secondary">{item.status}</Badge>
              </button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`刪除 ${item.applicantName} 的申請`}
                className="shrink-0 text-red-300 hover:bg-red-500/10 hover:text-red-200"
                onClick={() => setDeleting(item)}
                disabled={remove.isPending}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          </Card>
        ))}
        {!list.isPending && (list.data?.length ?? 0) === 0 ? (
          <Card className="px-5 py-10 text-center text-sm text-muted">目前沒有申請紀錄。</Card>
        ) : null}
      </div>

      {deleting ? (
        <Modal title="刪除申請" onClose={() => { if (!remove.isPending) setDeleting(null); }}>
          <p className="text-sm leading-relaxed text-muted">
            確定要刪除申請人「<span className="text-ink">{deleting.applicantName}</span>」
            （{deleting.discordHandle}）送出的「
            <span className="text-ink">{deleting.template?.title ?? deleting.formSlug}</span>」嗎？
          </p>
          <p className="mt-3 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm leading-relaxed text-red-200">
            此操作無法復原。刪除後，該申請人可以立即重新申請這份表單；
            若改用「已駁回」，申請會保留七天，七天後自動刪除，申請人屆時才能再次申請。
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={remove.isPending}>
              取消
            </Button>
            <Button
              className="bg-red-500 text-white shadow-none hover:bg-red-400"
              onClick={() => remove.mutate(deleting)}
              disabled={remove.isPending}
            >
              {remove.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
              確定刪除申請
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* ------------------------------ members ------------------------------ */

export function MembersTab({ permissions }: { permissions: string[] }) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['admin', 'members'],
    queryFn: adminMembersApi.list,
    retry: false,
  });
  const [notice, setNotice] = useState<Notice | null>(null);
  const canManage = hasPermission(permissions, 'settings');

  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string | number; role: 'admin' | 'user' }) =>
      adminMembersApi.setRole(id, role),
    onSuccess: () => {
      setNotice({ kind: 'success', text: '角色已更新。' });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  if (list.isPending) return <p className="text-sm text-muted">載入成員中…</p>;
  if (list.isError) return <ErrorNote message={errorMessage(list.error)} />;
  const { users, members, roles } = list.data;

  return (
    <div className="flex flex-col gap-6">
      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <section>
        <p className="mb-2 font-heading text-lg font-bold">後台使用者（{users.length}）</p>
        <div className="flex flex-col gap-2">
          {users.map((user) => (
            <Card key={String(user.id)} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-heading font-semibold">{user.discordName}</p>
                <p className="truncate font-mono text-xs text-muted">Discord ID：{user.discordId}</p>
              </div>
              <Badge variant="secondary">{user.role ?? 'user'}</Badge>
              {canManage ? (
                user.role === 'admin' ? (
                  <Button variant="outline" size="sm" disabled={setRole.isPending}
                    onClick={() => setRole.mutate({ id: user.id, role: 'user' })}>
                    移除管理員
                  </Button>
                ) : (
                  <Button size="sm" disabled={setRole.isPending}
                    onClick={() => setRole.mutate({ id: user.id, role: 'admin' })}>
                    設為管理員
                  </Button>
                )
              ) : null}
            </Card>
          ))}
          {users.length === 0 ? (
            <Card className="px-5 py-8 text-center text-sm text-muted">尚無登入過的使用者。</Card>
          ) : null}
        </div>
        {!canManage ? (
          <p className="mt-2 text-xs text-muted">指派管理員需要「網站設定」權限。</p>
        ) : null}
      </section>

      <section>
        <p className="mb-2 font-heading text-lg font-bold">Discord 成員權限對照（{members.length}）</p>
        <div className="flex flex-col gap-2">
          {members.map((member) => (
            <Card key={member.id} className="px-4 py-3">
              <p className="font-heading font-semibold">{member.displayName}</p>
              <p className="font-mono text-xs text-muted">
                {member.discordId} · 角色 {member.roleIds.length} 個
                {member.note ? ` · ${member.note}` : ''}
              </p>
            </Card>
          ))}
          {members.length === 0 ? (
            <Card className="px-5 py-8 text-center text-sm text-muted">
              尚無 Discord 成員對照資料（由 Discord 同步寫入）。
            </Card>
          ) : null}
        </div>
      </section>

      <section>
        <p className="mb-2 font-heading text-lg font-bold">權限角色（{roles.length}）</p>
        <div className="flex flex-col gap-2">
          {roles.map((role) => (
            <Card key={role.id} className="px-4 py-3">
              <p className="font-heading font-semibold">{role.name}</p>
              <p className="mt-1 flex flex-wrap gap-1.5">
                {role.permissions.length > 0 ? (
                  role.permissions.map((p) => (
                    <Badge key={p} variant="secondary">{p}</Badge>
                  ))
                ) : (
                  <span className="text-xs text-muted">無權限</span>
                )}
              </p>
            </Card>
          ))}
          {roles.length === 0 ? (
            <Card className="px-5 py-8 text-center text-sm text-muted">尚無權限角色。</Card>
          ) : null}
        </div>
      </section>
    </div>
  );
}
