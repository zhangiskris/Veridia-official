import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from '../../lib/utils';

/** Same input styling as the public form pages. */
export const inputClass =
  'w-full rounded border border-line bg-bg px-3 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-neon/60 focus:outline-none focus:ring-2 focus:ring-neon/30 disabled:cursor-not-allowed disabled:opacity-50';

export const selectClass = cn(inputClass, '[color-scheme:dark]');

export function Field({
  label,
  htmlFor,
  required = false,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
        {required ? <span className="ml-1 text-neon" aria-hidden>*</span> : null}
      </label>
      {children}
      {hint ? <p className="text-xs leading-relaxed text-muted">{hint}</p> : null}
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-sm leading-relaxed text-red-300"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

export interface Notice {
  kind: 'success' | 'error';
  text: string;
}

export function NoticeBanner({
  notice,
  onDismiss,
}: {
  notice: Notice;
  onDismiss: () => void;
}) {
  if (notice.kind === 'error') {
    return (
      <div className="relative">
        <ErrorNote message={notice.text} />
        <button
          type="button"
          onClick={onDismiss}
          aria-label="關閉訊息"
          className="absolute right-2 top-2 rounded p-1 text-red-300/70 transition-colors hover:text-red-200"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    );
  }
  return (
    <div
      role="status"
      className="relative flex items-start gap-2 rounded border border-neon/40 bg-neon/10 px-3 py-2.5 pr-9 text-sm leading-relaxed text-neon"
    >
      <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{notice.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="關閉訊息"
        className="absolute right-2 top-2 rounded p-1 text-neon/70 transition-colors hover:text-neon"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
