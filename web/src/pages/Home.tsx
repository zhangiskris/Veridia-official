import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, FileText, Flag, Headset, Megaphone, Siren } from 'lucide-react';
import { useAnnouncements, useSiteConfig, useSymbols } from '../lib/api';
import { formatDate } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState } from '../components/States';
import { Badge } from '../components/ui/badge';
import { buttonVariants } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

function SectionTitle({ icon: Icon, title, eyebrow }: { icon: typeof Megaphone; title: string; eyebrow: string }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-neon">{eyebrow}</p>
        <h2 className="mt-1 flex items-center gap-2 font-heading text-2xl font-bold tracking-tight">
          <Icon className="size-5 text-neon" aria-hidden />
          {title}
        </h2>
      </div>
    </div>
  );
}

export function HomePage() {
  const { config, isFallback } = useSiteConfig();
  const announcements = useAnnouncements();
  const symbols = useSymbols();
  const founded = formatDate(config.foundedDate ?? config.founded ?? config.foundedAt);
  const discordUrl = config.discordSupportUrl ?? config.discordInviteUrl ?? config.discordUrl;

  return (
    <div className="flex flex-col gap-16">
      {/* Hero */}
      <section className="relative overflow-hidden rounded border border-line bg-card px-6 py-14 text-center sm:px-10 sm:py-20">
        <div className="hero-grid pointer-events-none absolute inset-0" aria-hidden />
        <FadeUp className="relative">
          <Badge variant="outline" className="font-mono tracking-[0.25em]">
            {config.code ?? 'VDR'}
            {config.nationNameEn ? ` · ${config.nationNameEn}` : ''}
          </Badge>
          <h1 className="neon-glow mx-auto mt-6 max-w-3xl font-heading text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-6xl">
            {config.nationName}
          </h1>
          {config.motto ? (
            <p className="mt-5 font-mono text-sm tracking-wide text-neon sm:text-base">
              「{config.motto}」
            </p>
          ) : null}
          {config.intro ? (
            <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              {config.intro}
            </p>
          ) : null}
          {founded ? (
            <p className="mt-6 inline-flex items-center gap-2 font-mono text-xs text-muted">
              <CalendarDays className="size-4 text-neon" aria-hidden />
              建國：{founded}
            </p>
          ) : null}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/wiki" className={buttonVariants({ size: 'lg' })}>
              認識國家 <ArrowRight aria-hidden />
            </Link>
            <Link to="/forms" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              申請表單
            </Link>
          </div>
          {isFallback ? (
            <p className="mt-8 font-mono text-[11px] text-muted">
              API 尚未連線，目前顯示預設內容。
            </p>
          ) : null}
        </FadeUp>
      </section>

      {/* Announcements */}
      <FadeUp>
        <section aria-labelledby="announcements-heading">
          <div id="announcements-heading">
            <SectionTitle icon={Megaphone} title="最新公告" eyebrow="Announcements" />
          </div>
          {announcements.isPending ? (
            <LoadingState label="載入公告中…" />
          ) : announcements.items.length === 0 ? (
            <EmptyState
              offline={announcements.isError}
              title="目前沒有公告"
              description={
                announcements.isError
                  ? '暫時無法連線到公告 API，稍後再回來查看。'
                  : '官方公告發布後會顯示在這裡。'
              }
            />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {announcements.items.slice(0, 6).map((item) => {
                const date = formatDate(item.publishedAt ?? item.createdAt);
                const body = item.content ?? item.body;
                return (
                  <li key={item.id}>
                    <Card className="h-full transition-colors hover:border-neon/40">
                      <CardHeader>
                        <div className="flex flex-wrap items-center gap-2">
                          {item.category ? <Badge>{item.category}</Badge> : null}
                          {item.isUrgent ? (
                            <Badge className="border-red-500/60 bg-red-500/10 text-red-300">
                              <Siren className="size-3" aria-hidden />
                              緊急
                            </Badge>
                          ) : null}
                          {item.documentNo ? (
                            <span className="font-mono text-[11px] text-muted">{item.documentNo}</span>
                          ) : null}
                        </div>
                        <CardTitle>{item.title}</CardTitle>
                        <CardDescription className="font-mono text-xs">
                          {[item.publisher, date].filter(Boolean).join(' · ') || '官方發布'}
                        </CardDescription>
                      </CardHeader>
                      {body ? (
                        <CardContent>
                          <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                            {body}
                          </p>
                        </CardContent>
                      ) : null}
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </FadeUp>

      {/* National symbols */}
      <FadeUp>
        <section aria-labelledby="symbols-heading">
          <div id="symbols-heading">
            <SectionTitle icon={Flag} title="國家象徵" eyebrow="National Symbols" />
          </div>
          {symbols.isPending ? (
            <LoadingState label="載入國家象徵中…" />
          ) : symbols.items.length === 0 ? (
            <EmptyState
              offline={symbols.isError}
              title="尚無國家象徵資料"
              description="國旗、國徽等象徵公布後會陳列在這裡。"
            />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {symbols.items.map((symbol) => {
                const image = symbol.imageUrl ?? symbol.url;
                return (
                  <li key={symbol.id}>
                    <Card className="h-full overflow-hidden transition-colors hover:border-neon/40">
                      {image ? (
                        <img
                          src={image}
                          alt={symbol.name}
                          loading="lazy"
                          className="aspect-[4/3] w-full border-b border-line object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[4/3] w-full items-center justify-center border-b border-line bg-bg">
                          <Flag className="size-10 text-neon/60" aria-hidden />
                        </div>
                      )}
                      <CardHeader>
                        <div className="flex items-center gap-2">
                          <CardTitle>{symbol.name}</CardTitle>
                          {symbol.type ?? symbol.category ? (
                            <Badge variant="secondary">{symbol.type ?? symbol.category}</Badge>
                          ) : null}
                        </div>
                        {symbol.description ? (
                          <CardDescription>{symbol.description}</CardDescription>
                        ) : null}
                      </CardHeader>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </FadeUp>

      {/* Discord support */}
      <FadeUp>
        <Card className="border-neon/30 px-6 py-8 sm:px-10">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.25em] text-neon">Support</p>
              <h2 className="mt-1 flex items-center gap-2 font-heading text-2xl font-bold tracking-tight">
                <Headset className="size-5 text-neon" aria-hidden />
                Discord 客服支援
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                有任何疑問、申請協助或外交聯繫需求，歡迎透過 Discord 客服機器人與我們聯繫。
              </p>
            </div>
            {discordUrl ? (
              <a
                href={discordUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ size: 'lg' })}
              >
                前往 Discord <ArrowRight aria-hidden />
              </a>
            ) : (
              <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
                <FileText className="size-4" aria-hidden />
                邀請連結待公布
              </span>
            )}
          </div>
        </Card>
      </FadeUp>
    </div>
  );
}
