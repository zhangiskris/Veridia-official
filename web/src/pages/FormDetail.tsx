import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Info, Send, Upload } from 'lucide-react';
import { useForm } from '../lib/api';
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

function FieldControl({ field }: { field: FormField }) {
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
      return (
        <div>
          <div
            className={cn(
              inputClass,
              'flex items-center gap-2 border-dashed text-muted',
            )}
            aria-disabled="true"
          >
            <Upload className="size-4 shrink-0" aria-hidden />
            <span>檔案上傳尚未開放</span>
          </div>
          <input id={id} name={fieldKey(field)} type="file" multiple disabled className="hidden" />
          <p className="mt-1.5 text-xs text-muted">
            檔案上傳功能將於後續階段開放，目前無法附加檔案；如需繳交附件，請先透過 Discord 客服聯繫。
          </p>
        </div>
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

function Field({ field }: { field: FormField }) {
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
      <FieldControl field={field} />
      {help ? <p className="mt-1.5 text-xs leading-relaxed text-muted">{help}</p> : null}
    </div>
  );
}

export function FormDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const form = useForm(slug);
  const [showPhase5, setShowPhase5] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Phase 5 will wire this to the submissions API. Until then, be honest:
    // nothing is sent anywhere.
    event.preventDefault();
    setShowPhase5(true);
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

      <Card className="max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
        {fields.length === 0 ? (
          <p className="text-sm text-muted">這份表單尚無欄位，內容建置中。</p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate={false}>
            {fields.map((field) => (
              <Field key={field.id ?? fieldKey(field)} field={field} />
            ))}

            {showPhase5 ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded border border-neon/40 bg-neon/10 px-4 py-3 text-sm text-ink"
              >
                <Info className="mt-0.5 size-4 shrink-0 text-neon" aria-hidden />
                <p>
                  線上送出功能將於 <span className="font-mono font-bold text-neon">Phase 5</span>{' '}
                  開放，目前尚未送出任何資料。請先保留填寫內容，或透過 Discord 客服聯繫辦理。
                </p>
              </div>
            ) : null}

            <div>
              <Button type="submit" size="lg">
                <Send aria-hidden /> 送出申請
              </Button>
              <p className="mt-2 font-mono text-[11px] text-muted">
                線上送出將於 Phase 5 開放。
              </p>
            </div>
          </form>
        )}
      </Card>
    </FadeUp>
  );
}
