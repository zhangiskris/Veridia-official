import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ImagePlus, Info, Loader2, Lock, MessageCircle, Pencil, Send, X } from 'lucide-react';
import { discordLoginUrl, errorMessage, publicFormsApi, useForm, useMe, useMySubmission, useUploadsConfigured, type MySubmission, type SubmitResult } from '../lib/api';
import { cn } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { Button, buttonVariants } from '../components/ui/button';
import { Card } from '../components/ui/card';
import type { FormField } from '../lib/types';

const inputClass =
  'w-full rounded border border-line bg-bg px-3 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-neon/60 focus:outline-none focus:ring-2 focus:ring-neon/30 disabled:cursor-not-allowed disabled:opacity-50';

function optionParts(option: string | { label: string; value: string }) {
  return typeof option === 'string' ? { label: option, value: option } : option;
}

function fieldKey(field: FormField): string {
  return field.key ?? field.name ?? field.label;
}


async function resizeImageToDataUrl(file: File, maxChars = 2_800_000): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let quality = 0.85;
  let url = canvas.toDataURL('image/jpeg', quality);
  while (url.length > maxChars && quality > 0.4) {
    quality -= 0.1;
    url = canvas.toDataURL('image/jpeg', quality);
  }
  if (url.length > maxChars) throw new Error(`附件「${file.name}」太大了，請換小一點的圖片。`);
  return url;
}

interface FileItem {
  name: string;
  size?: number;
  contentType?: string;
  dataUrl?: string;
  key?: string;
}

function FilesField({ field, value }: { field: FormField; value?: unknown }) {
  const key = fieldKey(field);
  const id = `field-${key}`;
  const maxFiles = field.maxFiles ?? 5;
  const [items, setItems] = useState<FileItem[]>(
    Array.isArray(value) ? (value as FileItem[]) : [],
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSelect(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const picked = Array.from(fileList);
    const room = maxFiles - items.length;
    if (room <= 0) {
      setError(`最多只能上傳 ${maxFiles} 張，已達上限。`);
      return;
    }
    const accepted = picked.slice(0, room);
    setError(
      picked.length > room
        ? `最多只能上傳 ${maxFiles} 張，超出的 ${picked.length - room} 張未加入。`
        : null,
    );
    setBusy(true);
    try {
      const added: FileItem[] = [];
      // Keep the whole submission within the API body limit when many
      // images are allowed (e.g. 8 passport photos).
      const perFileBudget = maxFiles > 5 ? 1_400_000 : 2_800_000;
      for (const file of accepted) {
        if (!file.type.startsWith('image/')) {
          throw new Error(`附件「${file.name}」不是圖片，目前僅支援圖片上傳。`);
        }
        const dataUrl = await resizeImageToDataUrl(file, perFileBudget);
        added.push({ name: file.name, size: file.size, contentType: 'image/jpeg', dataUrl });
      }
      setItems((prev) => [...prev, ...added].slice(0, maxFiles));
    } catch (e) {
      setError(e instanceof Error ? e.message : '圖片處理失敗，請換一張試試。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <input type="hidden" name={`${key}__json`} value={JSON.stringify(items)} />
      {items.length > 0 ? (
        <ul className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="relative">
              {item.dataUrl ? (
                <img
                  src={item.dataUrl}
                  alt={item.name}
                  className="h-28 w-full rounded border border-line object-contain bg-bg"
                />
              ) : (
                <span className="flex h-28 items-center justify-center rounded border border-line bg-bg px-2 text-center text-xs text-muted">
                  {item.name}
                </span>
              )}
              <span className="mt-1 block truncate text-xs text-muted">{item.name}</span>
              <button
                type="button"
                aria-label={`移除 ${item.name}`}
                onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-red-500"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label
        htmlFor={id}
        className={cn(
          'flex cursor-pointer items-center gap-2.5 rounded border border-dashed border-line bg-bg px-3 py-2.5 text-sm text-muted hover:border-neon/60 hover:text-neon',
          (busy || items.length >= maxFiles) && 'cursor-not-allowed opacity-50',
        )}
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
        {busy
          ? '圖片處理中…'
          : items.length >= maxFiles
            ? `已達上限 ${maxFiles} 張`
            : `選擇圖片上傳（已選 ${items.length} / ${maxFiles} 張）`}
      </label>
      <input
        id={id}
        type="file"
        accept="image/*"
        multiple
        disabled={busy || items.length >= maxFiles}
        className="sr-only"
        onChange={(e) => {
          void handleSelect(e.target.files);
          e.target.value = '';
        }}
      />
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-red-300">{error}</p>
      ) : null}
    </div>
  );
}

function FieldControl({ field, value }: { field: FormField; uploadsConfigured?: boolean; value?: unknown }) {
  const id = `field-${fieldKey(field)}`;
  const options = (field.options ?? []).map(optionParts);

  switch (field.type) {
    case 'textarea':
      return (
        <textarea
          id={id}
          name={fieldKey(field)}
          required={field.required}
          placeholder={field.placeholder}
          rows={5}
          defaultValue={typeof value === 'string' ? value : undefined}
          className={inputClass}
        />
      );
    case 'select':
      return (
        <select id={id} name={fieldKey(field)} required={field.required} className={inputClass} defaultValue={typeof value === 'string' ? value : ''}>
          <option value="" disabled>
            {field.placeholder ?? '請選擇'}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    case 'radio':
      return (
        <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby={`${id}-label`}>
          {options.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-center gap-2.5 rounded border border-line bg-bg px-3 py-2.5 text-sm has-[:checked]:border-neon/60 has-[:checked]:text-neon"
            >
              <input
                type="radio"
                name={fieldKey(field)}
                value={option.value}
                required={field.required}
                defaultChecked={value === option.value}
                className="accent-[#00f2ff]"
              />
              {option.label}
            </label>
          ))}
        </div>
      );
    case 'checkboxes':
      return (
        <div className="flex flex-col gap-2" role="group" aria-labelledby={`${id}-label`}>
          {options.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-center gap-2.5 rounded border border-line bg-bg px-3 py-2.5 text-sm has-[:checked]:border-neon/60 has-[:checked]:text-neon"
            >
              <input
                type="checkbox"
                name={fieldKey(field)}
                value={option.value}
                defaultChecked={Array.isArray(value) && value.includes(option.value)}
                className="accent-[#00f2ff]"
              />
              {option.label}
            </label>
          ))}
        </div>
      );
    case 'checkbox':
      return (
        <label className="flex cursor-pointer items-center gap-2.5 rounded border border-line bg-bg px-3 py-2.5 text-sm has-[:checked]:border-neon/60 has-[:checked]:text-neon">
          <input
            id={id}
            type="checkbox"
            name={fieldKey(field)}
            required={field.required}
            defaultChecked={value === true}
            className="accent-[#00f2ff]"
          />
          {field.placeholder ?? '是'}
        </label>
      );
    case 'files':
      return <FilesField field={field} value={value} />;
    case 'email':
    case 'date':
    case 'text':
    default:
      return (
        <input
          id={id}
          name={fieldKey(field)}
          type={field.type === 'email' ? 'email' : field.type === 'date' ? 'date' : 'text'}
          required={field.required}
          placeholder={field.placeholder}
          defaultValue={typeof value === 'string' ? value : undefined}
          className={cn(inputClass, field.type === 'date' && 'font-mono [color-scheme:dark]')}
        />
      );
  }
}

function Field({ field, uploadsConfigured, value }: { field: FormField; uploadsConfigured: boolean; value?: unknown }) {
  const id = `field-${fieldKey(field)}`;
  const help = field.helpText ?? field.description;
  const isGroup = field.type === 'radio' || field.type === 'checkboxes';
  return (
    <div>
      <label
        id={`${id}-label`}
        htmlFor={isGroup ? undefined : id}
        className="mb-2 block text-sm font-medium"
      >
        {field.label}
        {field.required ? <span className="ml-1 text-neon" aria-hidden>*</span> : null}
      </label>
      <FieldControl field={field} uploadsConfigured={uploadsConfigured} value={value} />
      {help ? <p className="mt-1.5 text-xs leading-relaxed text-muted">{help}</p> : null}
    </div>
  );
}

function formatTaipeiDateTime(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value));
}

function answerText(value: unknown): string {
  if (value === true) return '是';
  if (Array.isArray(value)) {
    return value
      .map((v) => (v && typeof v === 'object' ? ((v as { name?: string }).name ?? '附件') : String(v)))
      .join('、');
  }
  return value === undefined || value === null || value === '' ? '（未填）' : String(value);
}

export function FormDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const form = useForm(slug);
  const me = useMe();
  const mine = useMySubmission(slug, Boolean(me.data));
  const uploads = useUploadsConfigured();
  const uploadsConfigured = Boolean(uploads.data?.configured);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [editing, setEditing] = useState(false);
  const [savedEdit, setSavedEdit] = useState<MySubmission | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.data || submitting) return;
    const data = new FormData(event.currentTarget);
    const fields = form.data.fields ?? [];
    const existingAnswers = mine.data?.answers ?? {};
    setSubmitting(true);
    setSubmitError(null);
    try {
      const answers: Record<string, unknown> = {};
      for (const field of fields) {
        const key = fieldKey(field);
        if (field.type === 'checkboxes') {
          answers[key] = data.getAll(key).map(String);
        } else if (field.type === 'checkbox') {
          answers[key] = data.get(key) !== null;
        } else if (field.type === 'files') {
          const maxFiles = field.maxFiles ?? 5;
          let items: unknown[] = [];
          try {
            const raw = data.get(`${key}__json`);
            items = typeof raw === 'string' && raw ? (JSON.parse(raw) as unknown[]) : [];
          } catch {
            items = Array.isArray(existingAnswers[key]) ? existingAnswers[key] : [];
          }
          if (items.length > maxFiles) {
            throw new Error(`「${field.label}」最多只能上傳 ${maxFiles} 張。`);
          }
          if (field.required && items.length === 0) {
            throw new Error(`「${field.label}」為必填，請至少上傳一張圖片。`);
          }
          if (items.length > 0) answers[key] = items;
        } else {
          const value = data.get(key);
          if (typeof value === 'string' && value !== '') answers[key] = value;
        }
      }
      const payload = {
        applicantName: String(data.get('applicantName') ?? ''),
        discordHandle: String(data.get('discordHandle') ?? ''),
        answers,
      };
      if (mine.data) {
        const updated = await publicFormsApi.updateMine(form.data.slug, payload);
        setSavedEdit(updated.submission);
        setEditing(false);
        await mine.refetch();
      } else {
        const submitted = await publicFormsApi.submit(form.data.slug, payload);
        setResult(submitted);
        await mine.refetch();
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setSubmitError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (form.isPending) return <LoadingState label="載入表單中…" />;

  if (form.isError || !form.data) {
    return (
      <div>
        <PageHeading eyebrow="Forms" title="找不到這份表單" />
        <EmptyState
          offline={form.isError}
          title="表單不存在或尚未開放"
          description="這份表單可能還在建置中，或網址有誤。"
        />
        <Link to="/forms" className={`${buttonVariants({ variant: 'outline' })} mt-6`}>
          <ArrowLeft aria-hidden /> 回到表單列表
        </Link>
      </div>
    );
  }

  const fields = form.data.fields ?? [];

  return (
    <FadeUp>
      <Link to="/forms" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-neon">
        <ArrowLeft className="size-4" aria-hidden /> 申請表單
      </Link>
      <PageHeading
        eyebrow={form.data.slug}
        title={form.data.title ?? form.data.name ?? form.data.slug}
        description={form.data.description ?? form.data.intro ?? undefined}
      />
      {form.data.intro && form.data.intro !== form.data.description ? (
        <p className="mb-6 max-w-3xl whitespace-pre-wrap text-sm leading-relaxed text-muted">
          {form.data.intro.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
            /^https?:\/\//.test(part) ? (
              <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all text-neon underline">
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
      ) : null}

      {me.isPending || (me.data && mine.isPending) ? (
        <LoadingState label="確認登入狀態中…" />
      ) : !me.data ? (
        <Card className="max-w-3xl border-neon/30 px-5 py-6 sm:px-8 sm:py-8">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 size-6 shrink-0 text-neon" aria-hidden />
            <div>
              <p className="font-heading text-xl font-bold">填寫表單前請先登入 Discord</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                為避免重複送出與洗表單，本站表單需登入 Discord 帳號後填寫，
                一個帳號一份表單只能送出一次，送出後可再編輯。登入完成會自動回到這份表單。
              </p>
              <a
                href={discordLoginUrl(`/forms/${form.data.slug}`)}
                className={`${buttonVariants({ size: 'lg' })} mt-5`}
              >
                <MessageCircle aria-hidden /> 使用 Discord 登入
              </a>
            </div>
          </div>
        </Card>
      ) : result ? (
        <Card className="max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-neon" aria-hidden />
            <div>
              <p className="font-heading text-xl font-bold">申請已送出</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                目前狀態：{result.status}。之後回到這份表單即可查看或編輯你的申請；
                也可保存以下查詢連結查詢審核進度（查詢碼只會顯示這一次）。
              </p>
              <p className="mt-3 break-all rounded border border-neon/40 bg-neon/10 px-3 py-2.5 font-mono text-xs text-neon">
                {`${window.location.origin}${import.meta.env.BASE_URL}submissions/${result.id}?token=${result.queryToken}`}
              </p>
              <Link
                to={`/submissions/${result.id}?token=${result.queryToken}`}
                className={`${buttonVariants()} mt-4`}
              >
                查看申請狀態
              </Link>
            </div>
          </div>
        </Card>
      ) : mine.data && !editing ? (
        <Card className="max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-neon" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-heading text-xl font-bold">
                {savedEdit ? '已儲存修改' : '你已送出這份表單'}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                目前狀態：<span className="text-neon">{mine.data.status}</span>
                {mine.data.editable
                  ? '。一個帳號只能送出一次，如需更改請使用編輯，修改後將重新進入待審核。'
                  : mine.data.status === '已駁回'
                    ? mine.data.reapplyAt
                      ? `。此申請已駁回，冷卻期間無法編輯或重新送出；可於 ${formatTaipeiDateTime(mine.data.reapplyAt)}（台北時間）後再次申請。`
                      : '。此申請已駁回，冷卻期間無法編輯或重新送出；七天後即可再次申請。'
                    : '。此申請已完成審核，無法再編輯；如需更改請聯繫客服。'}
              </p>
              {mine.data.adminNote ? (
                <p className="mt-2 text-sm leading-relaxed text-muted">管理員備註：{mine.data.adminNote}</p>
              ) : null}
              <dl className="mt-5 flex flex-col gap-3">
                <div>
                  <dt className="text-xs text-muted">{form.data.nameField ?? '申請人姓名'}</dt>
                  <dd className="mt-0.5 break-words text-sm">{mine.data.applicantName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{form.data.discordField ?? 'Discord 帳號'}</dt>
                  <dd className="mt-0.5 break-words text-sm">{mine.data.discordHandle}</dd>
                </div>
                {fields.map((field) => (
                  <div key={field.id ?? fieldKey(field)}>
                    <dt className="text-xs text-muted">{field.label}</dt>
                    <dd className="mt-0.5 break-words text-sm">{answerText(mine.data!.answers[fieldKey(field)])}</dd>
                  </div>
                ))}
              </dl>
              {mine.data.editable ? (
                <Button size="lg" className="mt-6" onClick={() => { setSavedEdit(null); setEditing(true); }}>
                  <Pencil aria-hidden /> 編輯申請
                </Button>
              ) : null}
            </div>
          </div>
        </Card>
      ) : (
      <Card className="max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
        {fields.length === 0 ? (
          <p className="text-sm text-muted">這份表單尚無欄位，內容建置中。</p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <p className="text-sm text-muted">
              以 <span className="text-neon">{me.data.user.discordName}</span> 登入中
              {editing ? '，正在編輯你已送出的申請。' : '。一個帳號一份表單只能送出一次，送出後可再編輯。'}
            </p>
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="applicantName" className="mb-2 block text-sm font-medium">
                  {form.data.nameField ?? '申請人姓名'}
                  <span className="ml-1 text-neon" aria-hidden>*</span>
                </label>
                <input id="applicantName" name="applicantName" required className={inputClass} defaultValue={mine.data?.applicantName ?? ''} />
              </div>
              <div>
                <label htmlFor="discordHandle" className="mb-2 block text-sm font-medium">
                  {form.data.discordField ?? 'Discord 帳號'}
                  <span className="ml-1 text-neon" aria-hidden>*</span>
                </label>
                <input id="discordHandle" name="discordHandle" required className={inputClass} defaultValue={mine.data?.discordHandle ?? me.data.user.discordName} />
              </div>
            </div>
            {fields.map((field) => (
              <Field key={field.id ?? fieldKey(field)} field={field} uploadsConfigured={uploadsConfigured} value={mine.data?.answers[fieldKey(field)]} />
            ))}

            {submitError ? (
              <div role="alert" className="flex items-start gap-2.5 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>{submitError}</p>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <Button type="submit" size="lg" disabled={submitting}>
                {submitting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
                {submitting ? '儲存中…' : editing ? '儲存修改' : '送出申請'}
              </Button>
              {editing ? (
                <Button type="button" size="lg" variant="outline" disabled={submitting} onClick={() => setEditing(false)}>
                  取消編輯
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </Card>
      )}
    </FadeUp>
  );
}
