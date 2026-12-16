import { Inbox, Loader2, WifiOff } from 'lucide-react';
import { Card } from './ui/card';

export function LoadingState({ label = '載入中…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 font-mono text-sm text-muted" role="status">
      <Loader2 className="size-4 animate-spin text-neon" aria-hidden />
      {label}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  offline = false,
}: {
  title: string;
  description?: string;
  offline?: boolean;
}) {
  const Icon = offline ? WifiOff : Inbox;
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Icon className="size-6 text-muted" aria-hidden />
      <p className="font-heading font-semibold">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted">{description}</p> : null}
    </Card>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-8">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-neon">{eyebrow}</p>
      <h1 className="mt-2 font-heading text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      {description ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{description}</p> : null}
    </div>
  );
}
