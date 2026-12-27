import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  FileText,
  Flag,
  ExternalLink,
  Headset,
  Loader2,
  MessageCircle,
  Music,
  Pause,
  Play,
  Siren,
} from 'lucide-react';
import { DEFAULT_ANTHEM, useAnnouncements, useSiteConfig, useSymbols } from '../lib/api';
import { formatDate } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { Markdown, stripMarkdown } from '../components/Markdown';
import { Modal } from '../components/admin/fields';
import type { Announcement } from '../lib/types';
import { EmptyState, LoadingState } from '../components/States';
import { Badge } from '../components/ui/badge';
import { buttonVariants } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

/** Base44-style section header: cyan title, thin divider, number right. */
function SectionHeader({ title, index }: { title: string; index: string }) {
  return (
    <div className="mb-6 flex items-center gap-4">
      <h2 className="shrink-0 font-heading text-2xl font-black tracking-wide text-neon sm:text-3xl">
        {title}
      </h2>
      <span className="h-px flex-1 bg-line" aria-hidden />
      <span className="font-mono text-sm tracking-[0.3em] text-muted">{index}</span>
    </div>
  );
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** National anthem card with a tap-to-stream player (preload="none"). */
function AnthemCard({ title, altTitle, url }: { title: string; altTitle: string; url: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(Number.NaN);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    setError(false);
    setLoading(true);
    audio.play().catch(() => {
      setLoading(false);
      setPlaying(false);
      setError(true);
    });
  };

  const seekToRatio = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(duration) || duration <= 0) return;
    const next = Math.min(Math.max(ratio, 0), 1) * duration;
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const progress =
    Number.isFinite(duration) && duration > 0 ? Math.min(currentTime / duration, 1) : 0;

  return (
    <Card className="mt-6 overflow-hidden transition-colors hover:border-neon/40">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>國歌</Badge>
          <span className="font-mono text-[11px] tracking-[0.3em] text-muted">
            NATIONAL ANTHEM
          </span>
        </div>
        <CardTitle className="flex items-center gap-2.5 text-2xl">
          <Music className="size-6 shrink-0 text-neon" aria-hidden />
          {title}
        </CardTitle>
        {altTitle ? (
          <CardDescription className="text-base">又稱《{altTitle}》</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        <audio
          ref={audioRef}
          src={url}
          preload="none"
          onPlaying={() => {
            setPlaying(true);
            setLoading(false);
          }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setLoading(true)}
          onCanPlay={() => setLoading(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onDurationChange={(e) => setDuration(e.currentTarget.duration)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onError={() => {
            setLoading(false);
            setPlaying(false);
            setError(true);
          }}
        />
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? '暫停國歌' : '播放國歌'}
            className="flex size-14 shrink-0 items-center justify-center rounded-full border border-neon/60 bg-neon/10 text-neon transition-colors hover:bg-neon/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70"
          >
            {loading ? (
              <Loader2 className="size-6 animate-spin" aria-hidden />
            ) : playing ? (
              <Pause className="size-6" aria-hidden />
            ) : (
              <Play className="ml-0.5 size-6" aria-hidden />
            )}
          </button>
          <div className="min-w-0 flex-1">
            <div
              role="slider"
              tabIndex={0}
              aria-label="國歌播放進度"
              aria-valuemin={0}
              aria-valuemax={Number.isFinite(duration) ? Math.round(duration) : 0}
              aria-valuenow={Math.round(currentTime)}
              aria-valuetext={`${formatTime(currentTime)} / ${formatTime(duration)}`}
              className="flex h-11 cursor-pointer items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                seekToRatio((e.clientX - rect.left) / rect.width);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                if (!Number.isFinite(duration) || duration <= 0) return;
                seekToRatio((currentTime + (e.key === 'ArrowRight' ? 5 : -5)) / duration);
              }}
            >
              <div className="relative h-1.5 w-full overflow-hidden rounded bg-line">
                <div
                  className="absolute inset-y-0 left-0 rounded bg-neon"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
            </div>
            <div className="flex items-center justify-between font-mono text-xs text-muted">
              <span>{formatTime(currentTime)}</span>
              <span>{loading && !playing ? '載入中…' : formatTime(duration)}</span>
            </div>
          </div>
        </div>
        {error ? (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            音檔載入失敗，請檢查網路後再試，或
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-neon hover:underline"
            >
              開啟音檔 <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function HomePage() {
  const { config, isFallback } = useSiteConfig();
  const announcements = useAnnouncements();
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
  const symbols = useSymbols();
  const founded = formatDate(config.foundedDate ?? config.founded ?? config.foundedAt);
  const inviteUrl = config.discordInviteUrl ?? config.discordUrl;
  const supportUrl = config.discordSupportUrl;
  const flagSymbol =
    symbols.items.find((s) => (s.category ?? s.type) === '國旗' && (s.imageUrl ?? s.url)) ??
    symbols.items.find((s) => s.imageUrl ?? s.url);
  const flagImage = flagSymbol ? (flagSymbol.imageUrl ?? flagSymbol.url) : undefined;
  const nameEn = (config.nationNameEn ?? 'Veridia Democratic Republic').toUpperCase();
  const anthem = {
    title: config.anthemTitle?.trim() || DEFAULT_ANTHEM.title,
    altTitle: config.anthemAltTitle?.trim() || DEFAULT_ANTHEM.altTitle,
    url: config.anthemUrl?.trim() || DEFAULT_ANTHEM.url,
  };

  return (
    <div className="flex flex-col gap-20">
      {/* Hero */}
      <section className="hero-texture relative -mx-4 overflow-hidden border-y border-line px-5 py-16 text-center sm:-mx-6 sm:px-10 sm:py-24">
        <div className="hero-lines pointer-events-none absolute inset-0" aria-hidden />
        <FadeUp className="relative">
          <p className="kicker" style={{ letterSpacing: '0.5em' }}>
            {nameEn}
          </p>

          {flagImage ? (
            <figure className="mx-auto mt-10 w-full max-w-md">
              <div className="border border-line bg-black/50 p-3 sm:p-4">
                <img
                  src={flagImage}
                  alt={flagSymbol?.name ?? '共和國國旗'}
                  className="w-full object-cover"
                />
              </div>
              <figcaption className="mt-4 font-mono text-xs tracking-[0.35em] text-muted">
                共和國國旗 · NATIONAL FLAG
              </figcaption>
            </figure>
          ) : null}

          <h1 className="mx-auto mt-10 max-w-3xl font-heading text-5xl font-black leading-tight tracking-wide text-ink sm:text-7xl">
            {config.nationName}
          </h1>
          <span className="mx-auto mt-7 block h-px w-40 bg-gradient-to-r from-transparent via-neon/70 to-transparent" aria-hidden />

          {config.motto ? (
            <p className="mx-auto mt-7 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              建國理念 — <span className="font-semibold text-neon">{config.motto}</span>。
            </p>
          ) : null}
          {config.intro ? (
            <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              {config.intro}
            </p>
          ) : null}
          {founded ? (
            <p className="mt-5 inline-flex items-center gap-2 font-mono text-sm text-muted">
              <CalendarDays className="size-4 text-neon" aria-hidden />
              建國：{founded}
            </p>
          ) : null}

          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link to="/wiki" className={buttonVariants({ size: 'lg' })}>
              認識本國
            </Link>
            <a href="#join" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              進入共和國
            </a>
          </div>
          {isFallback ? (
            <p className="mt-8 font-mono text-[11px] text-muted">
              API 尚未連線，目前顯示預設內容。
            </p>
          ) : null}
          <ChevronDown className="mx-auto mt-12 size-6 animate-bounce text-neon" aria-hidden />
        </FadeUp>
      </section>

      {/* National symbols */}
      <FadeUp>
        <section aria-labelledby="symbols-heading">
          <div id="symbols-heading">
            <SectionHeader title="國家象徵" index="01" />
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
            <ul className="grid gap-6 md:grid-cols-2">
              {symbols.items.map((symbol) => {
                // 國徽用站內去背版、國旗用站內向量版；DB 資料不動
                const kind = symbol.category ?? symbol.type;
                const image =
                  kind === '國徽'
                    ? `${import.meta.env.BASE_URL}emblem.svg`
                    : kind === '國旗'
                      ? `${import.meta.env.BASE_URL}flag.svg`
                      : (symbol.imageUrl ?? symbol.url);
                return (
                  <li key={symbol.id}>
                    <Card className="h-full overflow-hidden transition-colors hover:border-neon/40">
                      <div className="border-b border-line bg-black/40 p-4 sm:p-6">
                        {image ? (
                          <img
                            src={image}
                            alt={symbol.name}
                            loading="lazy"
                            className="mx-auto max-h-72 w-full object-contain"
                          />
                        ) : (
                          <div className="flex aspect-[4/3] w-full items-center justify-center">
                            <Flag className="size-12 text-neon/60" aria-hidden />
                          </div>
                        )}
                      </div>
                      <CardHeader>
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-xl">{symbol.name}</CardTitle>
                          {symbol.type ?? symbol.category ? (
                            <Badge variant="secondary">{symbol.type ?? symbol.category}</Badge>
                          ) : null}
                        </div>
                        {symbol.description ? (
                          <CardDescription className="text-base">{symbol.description}</CardDescription>
                        ) : null}
                      </CardHeader>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
          <AnthemCard key={anthem.url} title={anthem.title} altTitle={anthem.altTitle} url={anthem.url} />
        </section>
      </FadeUp>

      {/* Announcements */}
      <FadeUp>
        <section aria-labelledby="announcements-heading">
          <div id="announcements-heading">
            <SectionHeader title="最新公告" index="02" />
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
                    <button
                      type="button"
                      onClick={() => setSelectedAnnouncement(item)}
                      aria-label={`查看公告全文：${item.title}`}
                      className="block h-full w-full text-left"
                    >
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
                            {stripMarkdown(body)}
                          </p>
                        </CardContent>
                      ) : null}
                    </Card>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </FadeUp>

      {selectedAnnouncement ? (
        <Modal title={selectedAnnouncement.title} wide onClose={() => setSelectedAnnouncement(null)}>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {selectedAnnouncement.category ? <Badge>{selectedAnnouncement.category}</Badge> : null}
              {selectedAnnouncement.isUrgent ? (
                <Badge className="border-red-500/60 bg-red-500/10 text-red-300">
                  <Siren className="size-3" aria-hidden />
                  緊急
                </Badge>
              ) : null}
              {selectedAnnouncement.documentNo ? (
                <span className="font-mono text-xs text-muted">{selectedAnnouncement.documentNo}</span>
              ) : null}
            </div>
            <p className="font-mono text-xs text-muted">
              {[
                selectedAnnouncement.publisher,
                formatDate(selectedAnnouncement.publishedAt ?? selectedAnnouncement.createdAt),
              ]
                .filter(Boolean)
                .join(' · ') || '官方發布'}
            </p>
            {(selectedAnnouncement.content ?? selectedAnnouncement.body) ? (
              <Markdown
                text={(selectedAnnouncement.content ?? selectedAnnouncement.body) as string}
                className="min-w-0 break-words text-[15px]"
              />
            ) : (
              <p className="text-sm text-muted">（無內文）</p>
            )}
            {selectedAnnouncement.attachments && selectedAnnouncement.attachments.length > 0 ? (
              <div className="flex flex-col gap-2 border-t border-line pt-4">
                <p className="text-sm font-bold">附件</p>
                {selectedAnnouncement.attachments.map((att) => (
                  <a
                    key={att.url}
                    href={att.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 break-all text-sm text-neon underline underline-offset-2 hover:opacity-80"
                  >
                    <FileText className="size-4 shrink-0" aria-hidden />
                    {att.name}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {/* Forms CTA */}
      <FadeUp>
        <section aria-labelledby="forms-heading">
          <div id="forms-heading">
            <SectionHeader title="申請表單" index="03" />
          </div>
          <Card className="flex flex-col items-start gap-5 px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-10">
            <p className="max-w-xl text-base leading-relaxed text-muted">
              公民申請、證件與各項許可皆可線上填表辦理，送出後可查詢審核進度。
            </p>
            <Link to="/forms" className={buttonVariants({ size: 'lg' })}>
              前往申請 <ArrowRight aria-hidden />
            </Link>
          </Card>
        </section>
      </FadeUp>

      {/* Join / contact */}
      <FadeUp>
        <section id="join" aria-labelledby="join-heading" className="scroll-mt-24 text-center">
          <p className="kicker">04&nbsp;&nbsp;/&nbsp;&nbsp;聯絡</p>
          <h2
            id="join-heading"
            className="mt-4 font-heading text-5xl font-black tracking-wide sm:text-6xl"
          >
            進入共和國
          </h2>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            所有外交、公民申請與日常交流，皆於本國 Discord 伺服器進行。點擊下方連結與我們會合。
          </p>

          {inviteUrl ? (
            <>
              <a
                href={inviteUrl}
                target="_blank"
                rel="noreferrer"
                className={`${buttonVariants({ size: 'lg' })} mt-10 w-full max-w-xl px-10 py-4 font-mono text-base tracking-[0.25em] sm:w-auto`}
              >
                <MessageCircle aria-hidden />
                SYNC TO DISCORD
              </a>
              <p className="mt-5 break-all font-mono text-sm text-muted">{inviteUrl}</p>
            </>
          ) : (
            <p className="mt-10 inline-flex items-center gap-2 font-mono text-sm text-muted">
              <FileText className="size-4" aria-hidden />
              邀請連結待公布
            </p>
          )}

          <div className="mx-auto mt-16 max-w-2xl border-t border-line pt-12">
            <h3 className="flex items-center justify-center gap-2.5 font-heading text-2xl font-black tracking-wide">
              <Headset className="size-6 text-neon" aria-hidden />
              需要協助？
            </h3>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted">
              將本國客服機器人加入您的 Discord，即可直接私訊客服人員。
            </p>
            {supportUrl ? (
              <a
                href={supportUrl}
                target="_blank"
                rel="noreferrer"
                className={`${buttonVariants({ variant: 'outline', size: 'lg' })} mt-7 border-neon/50 text-neon hover:bg-neon/10`}
              >
                <Headset aria-hidden />
                加入客服機器人
              </a>
            ) : null}
          </div>
        </section>
      </FadeUp>
    </div>
  );
}
