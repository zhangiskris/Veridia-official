import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { Modal } from '../components/admin/fields';
import { useWiki } from '../lib/api';
import { formatDate } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { buttonVariants } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import type { WikiEntry } from '../lib/types';

/** External data URL, only when it is a safe http/https link. */
function externalUrl(entry: WikiEntry): string | null {
  const raw = entry.sourceUrl?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? raw : null;
  } catch {
    return null;
  }
}

function hasContent(entry: WikiEntry): boolean {
  return Boolean(entry.content?.trim());
}

export function WikiPage() {
  const wiki = useWiki();
  const [selected, setSelected] = useState<WikiEntry | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, WikiEntry[]>();
    for (const entry of wiki.items) {
      const category = entry.category?.trim() || '未分類';
      map.set(category, [...(map.get(category) ?? []), entry]);
    }
    return [...map.entries()];
  }, [wiki.items]);

  return (
    <div>
      <PageHeading
        eyebrow="Wiki"
        title="國家百科"
        description="依分類彙整的國家知識庫：制度、歷史、地理與文化。"
      />
      {wiki.isPending ? (
        <LoadingState label="載入百科中…" />
      ) : wiki.items.length === 0 ? (
        <EmptyState
          offline={wiki.isError}
          title="百科尚無條目"
          description={
            wiki.isError ? '暫時無法連線到百科 API，稍後再回來查看。' : '條目建立後會依分類顯示在這裡。'
          }
        />
      ) : (
        <div className="flex flex-col gap-12">
          {groups.map(([category, entries], groupIndex) => (
            <FadeUp key={category} delay={Math.min(groupIndex * 0.05, 0.2)}>
              <section aria-label={category}>
                <h2 className="mb-4 flex items-center gap-2 font-heading text-xl font-bold tracking-tight">
                  <BookOpen className="size-5 text-neon" aria-hidden />
                  {category}
                  <Badge variant="secondary">{entries.length}</Badge>
                </h2>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {entries.map((entry) => {
                    const updated = formatDate(entry.updatedAt);
                    const text = entry.summary?.trim()
                      ? entry.summary
                      : hasContent(entry)
                        ? entry.content
                        : null;
                    const url = externalUrl(entry);
                    // URL-only entries jump straight to the external page;
                    // anything with internal content opens the modal first.
                    const urlOnly = Boolean(url) && !hasContent(entry);
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (urlOnly && url) {
                              window.open(url, '_blank', 'noopener,noreferrer');
                            } else {
                              setSelected(entry);
                            }
                          }}
                          className="block h-full w-full cursor-pointer rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/60"
                          aria-label={
                            urlOnly
                              ? `前往資料網址：${entry.title}`
                              : `閱讀條目：${entry.title}`
                          }
                        >
                          <Card className="h-full transition-colors hover:border-neon/40">
                            <CardHeader>
                              <CardTitle>{entry.title}</CardTitle>
                              {updated ? (
                                <CardDescription className="font-mono text-xs">
                                  更新於 {updated}
                                </CardDescription>
                              ) : null}
                            </CardHeader>
                            <CardContent>
                              {text ? (
                                <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                                  {text}
                                </p>
                              ) : null}
                              <p className={`text-sm font-medium text-neon ${text ? 'mt-3' : ''}`}>
                                {urlOnly ? '前往資料網址 →' : '閱讀全文 →'}
                              </p>
                            </CardContent>
                          </Card>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </FadeUp>
          ))}
        </div>
      )}
      {selected ? (
        <Modal title={selected.title} wide onClose={() => setSelected(null)}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {selected.category?.trim() ? (
                <Badge variant="secondary">{selected.category}</Badge>
              ) : null}
              {formatDate(selected.updatedAt) ? (
                <span className="font-mono">更新於 {formatDate(selected.updatedAt)}</span>
              ) : null}
            </div>
            {selected.subtitle ? (
              <p className="text-sm font-medium text-neon">{selected.subtitle}</p>
            ) : null}
            <p className="whitespace-pre-wrap text-sm leading-loose sm:text-base">
              {selected.content?.trim()
                ? selected.content
                : (selected.summary ?? '內容待補充。')}
            </p>
            {externalUrl(selected) ? (
              <div className="border-t border-line pt-4">
                <a
                  href={externalUrl(selected) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ size: 'lg', className: 'w-full sm:w-auto' })}
                >
                  跳轉至資料網址
                </a>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

export function WikiDetailPage() {
  const { id } = useParams();
  const wiki = useWiki();
  const entry = wiki.items.find((item) => String(item.id) === id);

  if (wiki.isPending && !entry) {
    return <LoadingState label="載入條目中…" />;
  }

  if (!entry) {
    return (
      <div>
        <Link to="/wiki" className="mb-6 inline-flex items-center gap-1 text-sm text-neon">
          <ArrowLeft className="size-4" aria-hidden /> 返回國家百科
        </Link>
        <EmptyState
          offline={wiki.isError}
          title="找不到這份條目"
          description={wiki.isError ? '暫時無法連線到百科 API，稍後再回來查看。' : '條目不存在或已被移除。'}
        />
      </div>
    );
  }

  const updated = formatDate(entry.updatedAt);
  const body = entry.content?.trim() ? entry.content : null;

  return (
    <article>
      <Link to="/wiki" className="mb-6 inline-flex items-center gap-1 text-sm text-neon">
        <ArrowLeft className="size-4" aria-hidden /> 返回國家百科
      </Link>
      <PageHeading
        eyebrow={entry.category?.trim() || '國家百科'}
        title={entry.title}
        description={entry.subtitle ?? entry.summary ?? undefined}
      />
      {updated ? (
        <p className="mb-6 font-mono text-xs text-muted">更新於 {updated}</p>
      ) : null}
      <Card>
        <CardContent className="pt-6">
          {body ? (
            <p className="whitespace-pre-wrap text-sm leading-loose sm:text-base">{body}</p>
          ) : (
            <p className="text-sm leading-relaxed text-muted">
              {entry.summary ?? '內容待補充。'}
            </p>
          )}
          {externalUrl(entry) ? (
            <div className="mt-6 border-t border-line pt-4">
              <a
                href={externalUrl(entry) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ size: 'lg', className: 'w-full sm:w-auto' })}
              >
                跳轉至資料網址
              </a>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </article>
  );
}
