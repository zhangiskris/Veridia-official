import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Search } from 'lucide-react';
import { errorMessage, publicFormsApi } from '../lib/api';
import { FadeUp } from '../components/FadeUp';
import { LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Button, buttonVariants } from '../components/ui/button';
import { Card } from '../components/ui/card';

function formatTaipeiDateTime(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value));
}

const inputClass =
  'w-full rounded border border-line bg-bg px-3 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-neon/60 focus:outline-none focus:ring-2 focus:ring-neon/30';

/** Submitter checks their own application with id + query token. */
export function SubmissionStatusPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [submittedToken, setSubmittedToken] = useState(searchParams.get('token') ?? '');

  const query = useQuery({
    queryKey: ['submission-status', id, submittedToken],
    queryFn: () => publicFormsApi.querySubmission(id ?? '', submittedToken),
    enabled: Boolean(id && submittedToken),
    retry: false,
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmittedToken(token.trim());
  }

  return (
    <FadeUp>
      <Link to="/forms" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-neon">
        <ArrowLeft className="size-4" aria-hidden /> 申請表單
      </Link>
      <PageHeading eyebrow="Application Status" title="申請狀態查詢" />

      <Card className="max-w-2xl px-5 py-6 sm:px-8">
        {!submittedToken ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label htmlFor="queryToken" className="mb-2 block text-sm font-medium">
                查詢碼
              </label>
              <input
                id="queryToken"
                className={inputClass}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="送出申請時取得的查詢碼"
                required
              />
            </div>
            <Button type="submit" className="self-start">
              <Search aria-hidden /> 查詢
            </Button>
          </form>
        ) : query.isPending ? (
          <LoadingState label="查詢申請狀態中…" />
        ) : query.isError ? (
          <div className="flex flex-col gap-4">
            <p role="alert" className="text-sm text-red-300">{errorMessage(query.error)}</p>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <input
                className={inputClass}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="重新輸入查詢碼"
                required
              />
              <Button type="submit" className="self-start">
                <Search aria-hidden /> 重新查詢
              </Button>
            </form>
          </div>
        ) : query.data ? (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">表單</dt>
              <dd className="mt-0.5 font-heading font-semibold">{query.data.formTitle}</dd>
            </div>
            <div>
              <dt className="text-muted">申請人</dt>
              <dd className="mt-0.5">{query.data.applicantName}</dd>
            </div>
            <div>
              <dt className="text-muted">審核狀態</dt>
              <dd className="mt-1"><Badge>{query.data.status}</Badge></dd>
            </div>
            <div>
              <dt className="text-muted">送出時間</dt>
              <dd className="mt-0.5 font-mono text-xs">
                {new Date(query.data.createdAt).toLocaleString('zh-TW')}
              </dd>
            </div>
            {query.data.status === '已駁回' ? (
              <div className="sm:col-span-2 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-red-200">
                此申請已駁回，冷卻期間無法重新申請
                {query.data.reapplyAt
                  ? `；可於 ${formatTaipeiDateTime(query.data.reapplyAt)}（台北時間）後再次申請。`
                  : '；七天後即可再次申請。'}
              </div>
            ) : null}
            {query.data.adminNote ? (
              <div className="sm:col-span-2">
                <dt className="text-muted">管理員備註</dt>
                <dd className="mt-0.5 whitespace-pre-wrap">{query.data.adminNote}</dd>
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
                {query.isFetching ? <Loader2 className="animate-spin" aria-hidden /> : null}
                重新整理狀態
              </Button>
            </div>
          </dl>
        ) : null}
      </Card>

      <Link to="/forms" className={`${buttonVariants({ variant: 'outline' })} mt-6`}>
        <ArrowLeft aria-hidden /> 回到表單列表
      </Link>
    </FadeUp>
  );
}
