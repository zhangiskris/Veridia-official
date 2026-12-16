import { useMemo } from 'react';
import { BookOpen } from 'lucide-react';
import { useWiki } from '../lib/api';
import { formatDate } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import type { WikiEntry } from '../lib/types';

export function WikiPage() {
  const wiki = useWiki();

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
                    const text = entry.summary ?? entry.content;
                    return (
                      <li key={entry.id}>
                        <Card className="h-full transition-colors hover:border-neon/40">
                          <CardHeader>
                            <CardTitle>{entry.title}</CardTitle>
                            {updated ? (
                              <CardDescription className="font-mono text-xs">
                                更新於 {updated}
                              </CardDescription>
                            ) : null}
                          </CardHeader>
                          {text ? (
                            <CardContent>
                              <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                                {text}
                              </p>
                            </CardContent>
                          ) : null}
                        </Card>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </FadeUp>
          ))}
        </div>
      )}
    </div>
  );
}
