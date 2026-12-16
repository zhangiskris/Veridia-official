import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList } from 'lucide-react';
import { useForms } from '../lib/api';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card';

export function FormsPage() {
  const forms = useForms();

  return (
    <div>
      <PageHeading
        eyebrow="Forms"
        title="申請表單"
        description="選擇要填寫的表單。線上送出功能將於 Phase 5 開放。"
      />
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
