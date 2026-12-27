import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, ClipboardList } from 'lucide-react';
import { useForms, useMe, useMySubmissions, type MySubmissionSummary } from '../lib/api';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card';
import { cn } from '../lib/utils';

/** Status pill colours, matched to the site's near-black/teal theme. */
const STATUS_STYLES: Record<string, string> = {
  待審核: 'border-neon/40 bg-neon/10 text-neon',
  審核中: 'border-amber-300/40 bg-amber-300/10 text-amber-200',
  已通過: 'border-emerald-300/40 bg-emerald-300/10 text-emerald-200',
  已駁回: 'border-red-400/40 bg-red-400/10 text-red-300',
};

function formatTaipeiDate(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(value));
}

function MySubmissionsBlock({ items }: { items: MySubmissionSummary[] }) {
  if (items.length === 0) return null;
  return (
    <section
      aria-label="我的申請審核狀況"
      className="mb-8 rounded-lg border border-line bg-white/[0.02] p-4 sm:p-5"
    >
      <h2 className="mb-3 text-base font-bold text-ink">我的申請審核狀況</h2>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to={`/forms/${encodeURIComponent(item.formSlug)}`}
              className="flex items-center gap-3 rounded-md border border-line bg-bg px-3.5 py-3 transition-colors hover:border-neon/40"
            >
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                {item.formTitle}
              </span>
              {item.status === '已駁回' && item.reapplyAt ? (
                <span className="hidden shrink-0 text-xs text-muted sm:inline">
                  {formatTaipeiDate(item.reapplyAt)} 後可重新申請
                </span>
              ) : null}
              <span
                className={cn(
                  'shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                  STATUS_STYLES[item.status] ?? 'border-line bg-white/5 text-muted',
                )}
              >
                {item.status}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
            </Link>
            {item.status === '已駁回' && item.reapplyAt ? (
              <p className="mt-1 px-1 text-xs text-muted sm:hidden">
                {formatTaipeiDate(item.reapplyAt)} 後可重新申請
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FormsPage() {
  const forms = useForms();
  const me = useMe();
  const mine = useMySubmissions(Boolean(me.data));

  return (
    <div>
      <PageHeading
        eyebrow="Forms"
        title="申請表單"
        description="選擇要填寫的表單。填寫前需先登入 Discord，一個帳號一份表單只能送出一次。"
      />
      <MySubmissionsBlock items={mine.data ?? []} />
      {forms.isPending ? (
        <LoadingState label="載入表單中…" />
      ) : forms.items.length === 0 ? (
        <EmptyState
          offline={forms.isError}
          title="目前沒有可申請的表單"
          description={
            forms.isError ? '暫時無法連線到表單 API，稍後再回來查看。' : '表單開放後會列在這裡。'
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {forms.items.map((form, index) => (
            <li key={form.id}>
              <FadeUp delay={Math.min(index * 0.05, 0.2)} className="h-full">
                <Link to={`/forms/${encodeURIComponent(form.slug)}`} className="block h-full">
                  <Card className="flex h-full flex-col transition-colors hover:border-neon/40">
                    <CardHeader className="flex-1">
                      <ClipboardList className="size-6 text-neon" aria-hidden />
                      <CardTitle>{form.title ?? form.name ?? form.slug}</CardTitle>
                      {form.description ? (
                        <CardDescription className="line-clamp-3">{form.description}</CardDescription>
                      ) : null}
                    </CardHeader>
                    <CardFooter className="justify-between">
                      <Badge variant="secondary">{form.fields?.length ?? 0} 個欄位</Badge>
                      <span className="inline-flex items-center gap-1 text-sm text-neon">
                        填寫 <ArrowRight className="size-4" aria-hidden />
                      </span>
                    </CardFooter>
                  </Card>
                </Link>
              </FadeUp>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
