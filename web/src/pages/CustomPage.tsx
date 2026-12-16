import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink } from 'lucide-react';
import { useCustomPage } from '../lib/api';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { buttonVariants } from '../components/ui/button';
import { Card } from '../components/ui/card';
import type { PageBlock } from '../lib/types';

function Block({ block }: { block: PageBlock }) {
  if (block.type === 'text') {
    const text = block.text ?? block.content;
    if (!text && !block.heading) return null;
    return (
      <div>
        {block.heading ? (
          <h2 className="mb-2 font-heading text-xl font-bold tracking-tight">{block.heading}</h2>
        ) : null}
        {text ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted sm:text-base">
            {text}
          </p>
        ) : null}
      </div>
    );
  }

  const url = block.url ?? block.href;
  const label = block.label ?? block.title ?? block.fileName ?? url ?? '未命名連結';
  const isFile = block.type === 'file';

  if (!url) {
    return (
      <Card className="px-5 py-4 text-sm text-muted">
        {label}（連結尚未提供）
      </Card>
    );
  }

  return (
    <Card className="transition-colors hover:border-neon/40">
      <a
        href={url}
        target={isFile ? undefined : '_blank'}
        rel="noreferrer"
        download={isFile ? (block.fileName ?? true) : undefined}
        className="flex items-center justify-between gap-4 px-5 py-4"
      >
        <span>
          <span className="block font-heading font-semibold">{label}</span>
          {block.description ? (
            <span className="mt-0.5 block text-sm text-muted">{block.description}</span>
          ) : null}
          {isFile && block.fileName ? (
            <span className="mt-0.5 block font-mono text-xs text-muted">{block.fileName}</span>
          ) : null}
        </span>
        {isFile ? (
          <Download className="size-5 shrink-0 text-neon" aria-hidden />
        ) : (
          <ExternalLink className="size-5 shrink-0 text-neon" aria-hidden />
        )}
      </a>
    </Card>
  );
}

export function CustomPagePage() {
  const { slug } = useParams<{ slug: string }>();
  const page = useCustomPage(slug);

  if (page.isPending) return <LoadingState label="載入頁面中…" />;

  if (page.isError || !page.data) {
    return (
      <div>
        <PageHeading eyebrow="Page" title="找不到這個頁面" />
        <EmptyState
          offline={page.isError}
          title="頁面不存在或尚未發布"
          description="這個自訂頁面可能還在建置中，或網址有誤。"
        />
        <Link to="/" className={`${buttonVariants({ variant: 'outline' })} mt-6`}>
          <ArrowLeft aria-hidden /> 回到首頁
        </Link>
      </div>
    );
  }

  const blocks = page.data.blocks ?? [];

  return (
    <FadeUp>
      <PageHeading
        eyebrow={page.data.slug}
        title={page.data.title}
        description={page.data.description ?? page.data.subtitle ?? undefined}
      />
      {blocks.length === 0 ? (
        <EmptyState title="此頁面尚無內容" description="內容發布後會顯示在這裡。" />
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          {blocks.map((block, index) => (
            <Block key={block.id ?? index} block={block} />
          ))}
        </div>
      )}
    </FadeUp>
  );
}
