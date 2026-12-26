import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from '../../lib/utils';

/** Same input styling as the public form pages. */
export const inputClass =
  'w-full rounded border border-line bg-bg px-4 py-3.5 text-base text-ink placeholder:text-muted/60 focus:border-neon/70 focus:outline-none focus:ring-2 focus:ring-neon/25 disabled:cursor-not-allowed disabled:opacity-50';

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
    <div className={cn('flex flex-col gap-2.5', className)}>
      <label htmlFor={htmlFor} className="text-base font-semibold">
        {label}
        {required ? <span className="ml-1 text-neon" aria-hidden>*</span> : null}
      </label>
      {children}
      {hint ? <p className="text-sm leading-relaxed text-muted">{hint}</p> : null}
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

/** Hand-written modal dialog (no extra packages): fixed overlay, ESC /
 *  backdrop click to close, body scroll lock, basic focus management.
 *  Mobile: full-width sheet with its own scroll. */
export function Modal({
  title,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([type="file"]), textarea, select, button',
    );
    (first ?? panel)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && panel) {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          'flex max-h-[92dvh] w-full flex-col rounded-t-lg border border-line bg-card shadow-[0_0_40px_rgba(94,232,221,0.12)] outline-none sm:rounded',
          wide ? 'sm:max-w-5xl' : 'sm:max-w-2xl',
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <p className="font-heading text-xl font-bold">{title}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉彈窗"
            className="rounded p-1.5 text-muted transition-colors hover:bg-bg hover:text-ink"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-6 sm:px-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
