import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  adminAlliesApi,
  adminPagesApi,
  adminSettingsApi,
  adminSymbolsApi,
  adminWikiApi,
  errorMessage,
} from '../../lib/api';
import type { PageBlock } from '../../lib/types';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorNote, Field, Modal, NoticeBanner, inputClass, selectClass, type Notice } from './fields';

/** Phase 4 admin tabs: config-driven CRUD for symbols/wiki/allies/pages,
 *  plus the site-settings form. Same styling as AnnouncementsTab. */

type FieldKind = 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'date' | 'image' | 'flag';

interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: string[];
  hint?: string;
  /** Number field where blank means null (server decides), not 0. */
  blankAsNull?: boolean;
  rows?: number;
}

interface CrudTabConfig {
  resource: string;
  title: string;
  api: {
    list: () => Promise<Array<Record<string, unknown>>>;
    create: (body: Record<string, unknown>) => Promise<unknown>;
    update: (id: string | number, body: Record<string, unknown>) => Promise<unknown>;
    remove: (id: string | number) => Promise<unknown>;
  };
  fields: FieldDef[];
  rowTitle: (item: Record<string, unknown>) => string;
  rowMeta?: (item: Record<string, unknown>) => string;
  defaults: Record<string, unknown>;
  /** Extra editor (custom page blocks). */
  extra?: 'blocks';
}

function toFormValue(kind: FieldKind, value: unknown): string | boolean {
  if (kind === 'checkbox') return Boolean(value);
  if (value === null || value === undefined) return kind === 'number' ? '0' : '';
  if (kind === 'date' && typeof value === 'string') return value.slice(0, 10);
  return String(value);
}

/**
 * Rasterize an uploaded flag to a PNG data URL capped at 512px wide
 * (iteratively downscaled until under ~350k chars) for DB storage.
 * SVG uploads are drawn to canvas, so no markup is ever stored.
 */
async function flagFileToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  // Cap the longest side at 512px, preserving aspect ratio (square/tall flags included).
  let width = Math.round(bitmap.width * Math.min(1, 512 / Math.max(bitmap.width, bitmap.height)));
  for (;;) {
    const scale = width / bitmap.width;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    if (url.length <= 350_000 || width <= 128) return url;
    width = Math.round(width * 0.7);
  }
}

function CrudTab({ config }: { config: CrudTabConfig }) {
  const queryClient = useQueryClient();
  const queryKey = ['admin', config.resource];
  const list = useQuery({ queryKey, queryFn: config.api.list, retry: false });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean> | null>(null);
  const [blocks, setBlocks] = useState<PageBlock[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: [config.resource] });
    void queryClient.invalidateQueries({ queryKey: ['nav-pages'] });
    void queryClient.invalidateQueries({ queryKey: ['site-config'] });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const body: Record<string, unknown> = {};
      for (const field of config.fields) {
        const value = form[field.key];
        if (field.kind === 'checkbox') body[field.key] = Boolean(value);
        else if (field.kind === 'number')
          body[field.key] =
            field.blankAsNull && (value === '' || value === null || value === undefined)
              ? null
              : Number(value) || 0;
        else body[field.key] = typeof value === 'string' && value.trim() ? value : field.required ? value : null;
      }
      if (config.extra === 'blocks') body.blocks = blocks;
      if (editingId) await config.api.update(editingId, body);
      else await config.api.create(body);
    },
    onSuccess: () => {
      setNotice({ kind: 'success', text: editingId ? '已儲存修改。' : '已新增。' });
      setForm(null);
      setEditingId(null);
      invalidate();
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => config.api.remove(id),
    onSuccess: () => {
      setNotice({ kind: 'success', text: '已刪除。' });
      invalidate();
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  function startCreate() {
    const initial: Record<string, string | boolean> = {};
    for (const field of config.fields) initial[field.key] = toFormValue(field.kind, config.defaults[field.key]);
    setForm(initial);
    setBlocks([]);
    setEditingId(null);
  }

  function startEdit(item: Record<string, unknown>) {
    const initial: Record<string, string | boolean> = {};
    for (const field of config.fields) initial[field.key] = toFormValue(field.kind, item[field.key]);
    setForm(initial);
    setBlocks(Array.isArray(item.blocks) ? (item.blocks as PageBlock[]) : []);
    setEditingId(String(item.id));
  }

  return (
    <div className="flex flex-col gap-4">
      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {list.isPending ? '載入中…' : `共 ${list.data?.length ?? 0} 筆`}
        </p>
        <Button onClick={startCreate}>
          <Plus aria-hidden /> 新增{config.title}
        </Button>
      </div>

      {list.isError ? <ErrorNote message={errorMessage(list.error)} /> : null}

      {form ? (
        <Modal
          title={editingId ? `編輯${config.title}` : `新增${config.title}`}
          onClose={() => { setForm(null); setEditingId(null); }}
        >
          {notice?.kind === 'error' ? (
            <div className="mb-4"><NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /></div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {config.fields.map((field) => (
              <Field
                key={field.key}
                label={field.label}
                required={field.required}
                hint={field.hint}
                className={field.kind === 'textarea' || field.kind === 'image' || field.kind === 'flag' ? 'sm:col-span-2' : undefined}
              >
                {field.kind === 'textarea' ? (
                  <textarea
                    className={inputClass}
                    rows={field.rows ?? 4}
                    value={String(form[field.key] ?? '')}
                    onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                  />
                ) : field.kind === 'select' ? (
                  <select
                    className={selectClass}
                    value={String(form[field.key] ?? '')}
                    onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                  >
                    {(field.options ?? []).map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                ) : field.kind === 'checkbox' ? (
                  <label className="flex cursor-pointer items-center gap-2.5 rounded border border-line bg-bg px-3 py-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="accent-[#00f2ff]"
                      checked={Boolean(form[field.key])}
                      onChange={(e) => setForm({ ...form, [field.key]: e.target.checked })}
                    />
                    {field.label}
                  </label>
                ) : field.kind === 'image' ? (
                  <div className="flex flex-col gap-2">
                    {typeof form[field.key] === 'string' && form[field.key] ? (
                      <img
                        src={String(form[field.key])}
                        alt="預覽"
                        className="max-h-40 w-auto self-start rounded border border-line object-contain"
                      />
                    ) : null}
                    <input
                      type="file"
                      accept="image/*"
                      className="text-sm text-muted"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () =>
                          setForm((prev) => (prev ? { ...prev, [field.key]: String(reader.result) } : prev));
                        reader.readAsDataURL(file);
                      }}
                    />
                    <input
                      className={inputClass}
                      placeholder="或貼上圖片網址"
                      value={String(form[field.key] ?? '').startsWith('data:') ? '' : String(form[field.key] ?? '')}
                      onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                    />
                  </div>
                ) : field.kind === 'flag' ? (
                  <div className="flex flex-col gap-2">
                    {typeof form[field.key] === 'string' && form[field.key] ? (
                      <div className="flex items-center gap-3">
                        <img
                          src={String(form[field.key])}
                          alt="國旗預覽"
                          className="h-14 w-auto max-w-40 rounded border border-line object-contain"
                        />
                        <Button
                          variant="outline"
                          onClick={() => setForm({ ...form, [field.key]: '' })}
                        >
                          移除旗幟
                        </Button>
                      </div>
                    ) : (
                      <p className="text-sm text-muted">尚未設定旗幟，前台會顯示地球圖示。</p>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      className="text-sm text-muted"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        flagFileToDataUrl(file)
                          .then((url) =>
                            setForm((prev) => (prev ? { ...prev, [field.key]: url } : prev)),
                          )
                          .catch(() =>
                            setNotice({ kind: 'error', text: '圖片讀取失敗，請換一張圖片再試。' }),
                          );
                      }}
                    />
                  </div>
                ) : (
                  <input
                    className={inputClass}
                    type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                    value={String(form[field.key] ?? '')}
                    onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                  />
                )}
              </Field>
            ))}
          </div>

          {config.extra === 'blocks' ? (
            <BlocksEditor blocks={blocks} onChange={setBlocks} />
          ) : null}

          <div className="mt-5 flex gap-2">
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              儲存
            </Button>
            <Button variant="outline" onClick={() => { setForm(null); setEditingId(null); }}>
              取消
            </Button>
          </div>
        </Modal>
      ) : null}

      <div className="flex flex-col gap-2">
        {(list.data ?? []).map((item) => (
          <Card key={String(item.id)} className="flex items-center gap-3 px-4 py-3">
            {config.resource === 'allies' && typeof item.flagImage === 'string' && item.flagImage ? (
              <span className="flex w-14 shrink-0 items-center justify-center">
                <img
                  src={item.flagImage}
                  alt=""
                  className="h-8 w-auto max-w-14 rounded border border-line object-contain"
                />
              </span>
            ) : null}
            {config.resource === 'symbols' && typeof item.imageUrl === 'string' ? (
              <img
                src={item.imageUrl}
                alt=""
                className="h-10 w-14 shrink-0 rounded border border-line object-contain"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading font-semibold">{config.rowTitle(item)}</p>
              {config.rowMeta ? (
                <p className="truncate font-mono text-xs text-muted">{config.rowMeta(item)}</p>
              ) : null}
            </div>
            {item.published !== undefined ? (
              <Badge variant="secondary">{item.published ? '已發布' : '草稿'}</Badge>
            ) : null}
            <Button variant="ghost" size="icon" aria-label="編輯" onClick={() => startEdit(item)}>
              <Pencil aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="刪除"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`確定刪除「${config.rowTitle(item)}」？`)) {
                  remove.mutate(String(item.id));
                }
              }}
            >
              <Trash2 aria-hidden />
            </Button>
          </Card>
        ))}
        {!list.isPending && (list.data?.length ?? 0) === 0 ? (
          <Card className="px-5 py-10 text-center text-sm text-muted">尚無資料，點右上角新增。</Card>
        ) : null}
      </div>
    </div>
  );
}

function BlocksEditor({ blocks, onChange }: { blocks: PageBlock[]; onChange: (b: PageBlock[]) => void }) {
  const update = (index: number, patch: Partial<PageBlock>) =>
    onChange(blocks.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  return (
    <div className="mt-5 flex flex-col gap-3">
      <p className="text-sm font-medium">內容區塊</p>
      {blocks.map((block, index) => (
        <div key={index} className="rounded border border-line bg-bg px-3 py-3">
          <div className="mb-2 flex items-center gap-2">
            <select
              className={selectClass}
              value={block.type}
              onChange={(e) => update(index, { type: e.target.value as PageBlock['type'] })}
            >
              <option value="text">文字</option>
              <option value="link">連結</option>
              <option value="file">檔案</option>
            </select>
            <Button variant="ghost" size="icon" aria-label="刪除區塊"
              onClick={() => onChange(blocks.filter((_, i) => i !== index))}>
              <Trash2 aria-hidden />
            </Button>
          </div>
          {block.type === 'text' ? (
            <div className="flex flex-col gap-2">
              <input className={inputClass} placeholder="小標題（選填）" value={block.heading ?? ''}
                onChange={(e) => update(index, { heading: e.target.value })} />
              <textarea className={inputClass} rows={4} placeholder="內文" value={block.text ?? ''}
                onChange={(e) => update(index, { text: e.target.value })} />
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <input className={inputClass} placeholder="顯示文字" value={block.label ?? ''}
                onChange={(e) => update(index, { label: e.target.value })} />
              <input className={inputClass} placeholder="網址 https://…" value={block.url ?? ''}
                onChange={(e) => update(index, { url: e.target.value })} />
              <input className={inputClass} placeholder="說明（選填）" value={block.description ?? ''}
                onChange={(e) => update(index, { description: e.target.value })} />
              {block.type === 'file' ? (
                <input className={inputClass} placeholder="檔名（選填）" value={block.fileName ?? ''}
                  onChange={(e) => update(index, { fileName: e.target.value })} />
              ) : null}
            </div>
          )}
        </div>
      ))}
      <Button variant="outline" className="self-start"
        onClick={() => onChange([...blocks, { type: 'text', heading: '', text: '' }])}>
        <Plus aria-hidden /> 新增區塊
      </Button>
    </div>
  );
}

export function SymbolsTab() {
  return (
    <CrudTab
      config={{
        resource: 'symbols',
        title: '國家象徵',
        api: adminSymbolsApi as never,
        defaults: { category: '國旗', sortOrder: 0 },
        rowTitle: (i) => String(i.name ?? ''),
        rowMeta: (i) => `${String(i.category ?? '')} · 排序 ${String(i.sortOrder ?? 0)}`,
        fields: [
          { key: 'name', label: '名稱', kind: 'text', required: true },
          { key: 'category', label: '類別', kind: 'select', options: ['國旗', '國徽', '其他'] },
          { key: 'imageUrl', label: '圖片', kind: 'image', required: true, hint: '可上傳圖片（內嵌儲存）或貼上網址。' },
          { key: 'sortOrder', label: '排序', kind: 'number' },
          { key: 'description', label: '說明', kind: 'textarea', rows: 2 },
          { key: 'meaning', label: '象徵意義', kind: 'textarea', rows: 3 },
        ],
      }}
    />
  );
}

export function WikiTab() {
  return (
    <CrudTab
      config={{
        resource: 'wiki',
        title: '百科條目',
        api: adminWikiApi as never,
        defaults: { sortOrder: 0 },
        rowTitle: (i) => String(i.title ?? ''),
        rowMeta: (i) => `${String(i.category ?? '')} · 排序 ${String(i.sortOrder ?? 0)}`,
        fields: [
          { key: 'title', label: '標題', kind: 'text', required: true },
          { key: 'category', label: '分類', kind: 'text', required: true },
          { key: 'subtitle', label: '副標題', kind: 'text' },
          { key: 'establishedDate', label: '設立日期', kind: 'date' },
          { key: 'sortOrder', label: '排序', kind: 'number' },
          {
            key: 'sourceUrl',
            label: '資料網址（選填）',
            kind: 'text',
            hint: '填了網址、內容留空：訪客點卡片直接跳轉到這個網址。網址和內容都填：先跳視窗顯示內容，視窗下方有「跳轉至資料網址」按鈕。只填內容：跳視窗顯示內容。',
          },
          { key: 'summary', label: '摘要', kind: 'textarea', rows: 2 },
          {
            key: 'content',
            label: '內容',
            kind: 'textarea',
            rows: 8,
            hint: '可留空；留空且有填資料網址時，點卡片直接跳轉網址。',
          },
        ],
      }}
    />
  );
}

export function AlliesTab() {
  return (
    <CrudTab
      config={{
        resource: 'allies',
        title: '邦交國',
        api: adminAlliesApi as never,
        defaults: { sortOrder: '' },
        rowTitle: (i) => String(i.countryName ?? ''),
        rowMeta: (i) => `${String(i.visaStatus ?? '')} · 排序 ${String(i.sortOrder ?? 0)}`,
        fields: [
          { key: 'countryName', label: '國家名稱', kind: 'text', required: true },
          { key: 'visaStatus', label: '外交／簽證狀態', kind: 'text', required: true },
          {
            key: 'flagImage',
            label: '國家旗幟',
            kind: 'flag',
            hint: '上傳旗幟圖片，前台邦交國列表會顯示在國名旁邊；不設定則顯示地球圖示。',
          },
          {
            key: 'sortOrder',
            label: '排序',
            kind: 'number',
            blankAsNull: true,
            hint: '留空放最底下；填已被使用的數字，編輯時與對方互換、新增時對方移到最底下。',
          },
        ],
      }}
    />
  );
}

export function PagesTab() {
  return (
    <CrudTab
      config={{
        resource: 'pages',
        title: '自訂頁面',
        api: adminPagesApi as never,
        defaults: { published: false, showInNav: false, sortOrder: 0 },
        rowTitle: (i) => String(i.title ?? ''),
        rowMeta: (i) => `/p/${String(i.slug ?? '')}${i.showInNav ? ' · 顯示於選單' : ''}`,
        extra: 'blocks',
        fields: [
          { key: 'title', label: '標題', kind: 'text', required: true },
          { key: 'slug', label: 'Slug（網址）', kind: 'text', required: true, hint: '小寫英文、數字與連字號，例如 about-us。' },
          { key: 'subtitle', label: '副標題', kind: 'text' },
          { key: 'sortOrder', label: '排序', kind: 'number' },
          { key: 'published', label: '發布', kind: 'checkbox' },
          { key: 'showInNav', label: '顯示於主選單', kind: 'checkbox' },
        ],
      }}
    />
  );
}

export function SettingsTab() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: adminSettingsApi.get,
    retry: false,
  });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const values: Record<string, string> =
    form ??
    (settings.data
      ? {
          nationName: settings.data.nationName ?? '',
          motto: settings.data.motto ?? '',
          intro: settings.data.intro ?? '',
          foundedDate: settings.data.foundedDate?.slice(0, 10) ?? '',
          discordInviteUrl: settings.data.discordInviteUrl ?? '',
          wikiUrl: settings.data.wikiUrl ?? '',
          discordChannelId: settings.data.discordChannelId ?? '',
          discordSupportUrl: settings.data.discordSupportUrl ?? '',
          anthemTitle: settings.data.anthemTitle ?? '',
          anthemAltTitle: settings.data.anthemAltTitle ?? '',
          anthemUrl: settings.data.anthemUrl ?? '',
        }
      : {});

  const save = useMutation({
    mutationFn: () =>
      adminSettingsApi.update({
        ...values,
        foundedDate: values.foundedDate ? values.foundedDate : null,
      }),
    onSuccess: () => {
      setNotice({ kind: 'success', text: '網站設定已儲存。' });
      setForm(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      void queryClient.invalidateQueries({ queryKey: ['site-config'] });
    },
    onError: (error) => setNotice({ kind: 'error', text: errorMessage(error) }),
  });

  if (settings.isPending) return <p className="text-sm text-muted">載入設定中…</p>;
  if (settings.isError) return <ErrorNote message={errorMessage(settings.error)} />;

  const field = (
    key: string,
    label: string,
    kind: 'text' | 'textarea' | 'date' = 'text',
    hint?: string,
  ) => (
    <Field key={key} label={label} hint={hint} className={kind === 'textarea' ? 'sm:col-span-2' : undefined}>
      {kind === 'textarea' ? (
        <textarea className={inputClass} rows={4} value={values[key] ?? ''}
          onChange={(e) => setForm({ ...values, [key]: e.target.value })} />
      ) : (
        <input className={inputClass} type={kind} value={values[key] ?? ''}
          onChange={(e) => setForm({ ...values, [key]: e.target.value })} />
      )}
    </Field>
  );

  return (
    <div className="flex flex-col gap-4">
      {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} /> : null}
      <Card className="px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {field('nationName', '國家名稱')}
          {field('motto', '國家格言')}
          {field('intro', '國家簡介', 'textarea')}
          {field('foundedDate', '建國日期', 'date')}
          {field('discordInviteUrl', 'Discord 邀請連結')}
          {field('discordSupportUrl', 'Discord 客服連結')}
          {field('wikiUrl', '外部百科連結')}
          {field('discordChannelId', '公告頻道 ID', 'text', '留空則使用伺服器環境變數 DISCORD_CHANNEL_ID。')}
          {field('anthemTitle', '國歌名稱', 'text', '留空則顯示預設國歌「自由之風的吹拂」。')}
          {field('anthemAltTitle', '國歌別名（又稱）', 'text', '留空則顯示預設別名「頌我那繁星照耀之土地」。')}
          {field('anthemUrl', '國歌音檔網址', 'text', 'http/https 音檔直連（mp3 等），首頁點播放才串流載入；留空則使用預設音檔。')}
        </div>
        <Button className="mt-5" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          儲存設定
        </Button>
      </Card>
    </div>
  );
}
