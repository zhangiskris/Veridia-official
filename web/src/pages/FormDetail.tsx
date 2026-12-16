import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Info, Loader2, Send, Upload } from 'lucide-react';
import { errorMessage, publicFormsApi, useForm, useUploadsConfigured, type SubmitResult } from '../lib/api';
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

function FieldControl({ field, uploadsConfigured }: { field: FormField; uploadsConfigured: boolean }) {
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
          className={inputClass}
        />
      );
    case 'select':
      return (
        <select id={id} name={fieldKey(field)} required={field.required} className={inputClass} defaultValue="">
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
            className="accent-[#00f2ff]"
          />
          {field.placeholder ?? '是'}
        </label>
      );
    case 'files':
      if (!uploadsConfigured) {
        return (
          <div>
            <div
              className={cn(inputClass, 'flex items-center gap-2 border-dashed text-muted')}
              aria-disabled="true"
            >
              <Upload className="size-4 shrink-0" aria-hidden />
              <span>檔案上傳尚未開放</span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              檔案儲存尚未設定，目前無法附加檔案；如需繳交附件，請先透過 Discord 客服聯繫。
            </p>
          </div>
        );
      }
      return (
        <input
          id={id}
          name={fieldKey(field)}
          type="file"
          multiple
          required={field.required}
          className={cn(inputClass, 'file:mr-3 file:rounded file:border-0 file:bg-neon/15 file:px-3 file:py-1 file:text-neon')}
        />
      );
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
          className={cn(inputClass, field.type === 'date' && 'font-mono [color-scheme:dark]')}
        />
      );
  }
}

function Field({ field, uploadsConfigured }: { field: FormField; uploadsConfigured: boolean }) {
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
      <FieldControl field={field} uploadsConfigured={uploadsConfigured} />
      {help ? <p className="mt-1.5 text-xs leading-relaxed text-muted">{help}</p> : null}
    </div>
  );
}

export function FormDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const form = useForm(slug);
  const uploads = useUploadsConfigured();
  const uploadsConfigured = Boolean(uploads.data?.configured);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.data || submitting) return;
    const data = new FormData(event.currentTarget);
    const fields = form.data.fields ?? [];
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
          const files = data.getAll(key).filter(
            (v): v is File => v instanceof File && v.size > 0,
          );
          if (files.length > 0) {
            const uploaded = [];
            for (const file of files) {
              const presigned = await publicFormsApi.presign({
                formSlug: form.data.slug,
                fieldKey: key,
                fileName: file.name,
                contentType: file.type || undefined,
                size: file.size,
              });
              const put = await fetch(presigned.url, {
                method: 'PUT',
                body: file,
                headers: file.type ? { 'Content-Type': file.type } : undefined,
              });
              if (!put.ok) throw new Error(`附件「${file.name}」上傳失敗，請稍後再試。`);
              uploaded.push({
                key: presigned.key,
                name: file.name,
                size: file.size,
                contentType: file.type || undefined,
              });
            }
            answers[key] = uploaded;
          }
        } else {
          const value = data.get(key);
          if (typeof value === 'string' && value !== '') answers[key] = value;
        }
      }
      const submitted = await publicFormsApi.submit(form.data.slug, {
        applicantName: String(data.get('applicantName') ?? ''),
        discordHandle: String(data.get('discordHandle') ?? ''),
        answers,
      });
      setResult(submitted);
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

      {result ? (
        <Card className="max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-neon" aria-hidden />
            <div>
              <p className="font-heading text-xl font-bold">申請已送出</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                目前狀態：{result.status}。請保存以下查詢連結，之後可用它查詢審核進度
                （查詢碼只會顯示這一次）。
              </p>
              <p className="mt-3 break-all rounded border border-neon/40 bg-neon/10 px-3 py-2.5 font-mono text-xs text-neon">
                {`${window.location.origin}/submissions/${result.id}?token=${result.queryToken}`}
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
      ) : (
      <Card className="max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
        {fields.length === 0 ? (
          <p className="text-sm text-muted">這份表單尚無欄位，內容建置中。</p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="applicantName" className="mb-2 block text-sm font-medium">
                  {form.data.nameField ?? '申請人姓名'}
                  <span className="ml-1 text-neon" aria-hidden>*</span>
                </label>
                <input id="applicantName" name="applicantName" required className={inputClass} />
              </div>
              <div>
                <label htmlFor="discordHandle" className="mb-2 block text-sm font-medium">
                  {form.data.discordField ?? 'Discord 帳號'}
                  <span className="ml-1 text-neon" aria-hidden>*</span>
                </label>
                <input id="discordHandle" name="discordHandle" required className={inputClass} />
              </div>
            </div>
            {fields.map((field) => (
              <Field key={field.id ?? fieldKey(field)} field={field} uploadsConfigured={uploadsConfigured} />
            ))}

            {submitError ? (
              <div role="alert" className="flex items-start gap-2.5 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>{submitError}</p>
              </div>
            ) : null}

            <div>
              <Button type="submit" size="lg" disabled={submitting}>
                {submitting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
                {submitting ? '送出中…' : '送出申請'}
              </Button>
            </div>
          </form>
        )}
      </Card>
      )}
    </FadeUp>
  );
}
