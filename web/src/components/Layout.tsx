import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogIn, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { avatarUrl, authApi, discordLoginUrl, ME_QUERY_KEY, useMe, useNavPages, useSiteConfig } from '../lib/api';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '../lib/utils';
import { Button } from './ui/button';

const NAV_ITEMS = [
  { to: '/', label: '首頁', end: true },
  { to: '/wiki', label: '百科', end: false },
  { to: '/allies', label: '邦交國', end: false },
  { to: '/forms', label: '申請表單', end: false },
  { to: '/traveler-status', label: '入境狀態查詢', end: false },
  { to: '/citizen-status', label: '國民證件查驗', end: false },
] as const;

function navLinkClass({ isActive }: { isActive: boolean }) {
  return cn(
    'rounded px-3 py-2 text-base transition-colors hover:text-neon',
    isActive ? 'text-neon' : 'text-muted',
  );
}

export function Layout() {
  const { config } = useSiteConfig();
  const navPages = useNavPages();
  const navItems = [
    ...NAV_ITEMS,
    ...(navPages.data ?? []).map((page) => ({
      to: `/p/${page.slug}`,
      label: page.title,
      end: false,
    })),
  ];
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const me = useMe();
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: () => authApi.logout(),
    onSuccess: () => queryClient.setQueryData(ME_QUERY_KEY, null),
  });
  const user = me.data?.user;
  const av = user ? avatarUrl(user) : null;
  const canAdmin = Boolean(user && ((me.data?.permissions.length ?? 0) > 0 || user.role === 'admin'));
  const onAdmin = location.pathname.startsWith('/admin');

  return (
    <div className="flex min-h-screen min-w-0 max-w-full flex-col overflow-x-clip bg-bg font-sans text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" onClick={() => setOpen(false)}>
            <img
              src={`${import.meta.env.BASE_URL}emblem.svg`}
              alt=""
              aria-hidden
              width={35}
              height={32}
              className="h-8 w-auto shrink-0 object-contain"
            />
            <span className="font-heading text-lg font-bold tracking-wide sm:text-xl">
              {config.nationName}
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="主選單">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
            {!onAdmin && (user ? (
              <span className="ml-2 inline-flex items-center gap-2 rounded border border-line px-2.5 py-1.5 text-sm">
                {av ? <img src={av} alt="" className="size-6 rounded-full object-cover" /> : null}
                <span className="max-w-28 truncate font-medium">{user.discordName}</span>
                <button type="button" onClick={() => logout.mutate()} className="inline-flex items-center gap-1 text-muted transition-colors hover:text-neon">
                  <LogOut aria-hidden className="h-4 w-4" /> 登出
                </button>
              </span>
            ) : (
              <a href={discordLoginUrl(location.pathname)} className="ml-2 inline-flex items-center gap-1.5 rounded border border-neon/60 px-3 py-1.5 text-sm font-medium text-neon transition-colors hover:bg-neon/10">
                <LogIn aria-hidden className="h-4 w-4" /> 用 Discord 登入
              </a>
            ))}
            {canAdmin && !onAdmin ? (
              <Link to="/admin" className="ml-2 inline-flex items-center gap-1.5 rounded border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:border-neon hover:text-neon">
                <ShieldCheck aria-hidden className="h-4 w-4" /> 後台
              </Link>
            ) : null}
          </nav>

          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-expanded={open}
            aria-label={open ? '關閉選單' : '開啟選單'}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </Button>
        </div>

        {open ? (
          <nav
            className="border-t border-line bg-bg px-4 py-3 md:hidden"
            aria-label="行動版主選單"
            key={location.pathname}
          >
            <ul className="flex flex-col">
              {navItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(navLinkClass({ isActive }), 'block py-3.5 text-lg font-medium')
                    }
                    onClick={() => setOpen(false)}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
              {!onAdmin ? (
              <li className="mt-2 border-t border-line pt-3">
                {user ? (
                  <div className="flex items-center justify-center gap-2 rounded border border-line px-3 py-3 text-base">
                    {av ? <img src={av} alt="" className="size-6 rounded-full object-cover" /> : null}
                    <span className="max-w-40 truncate font-medium">{user.discordName}</span>
                    <button type="button" onClick={() => logout.mutate()} className="inline-flex items-center gap-1 text-muted">
                      <LogOut aria-hidden className="h-4 w-4" /> 登出
                    </button>
                  </div>
                ) : (
                  <a href={discordLoginUrl(location.pathname)} className="flex items-center justify-center gap-2 rounded border border-neon/60 px-3 py-3 text-base font-medium text-neon">
                    <LogIn aria-hidden className="h-4 w-4" /> 用 Discord 登入
                  </a>
                )}
              </li>
              ) : null}
              {canAdmin && !onAdmin ? (
              <li className="mt-2">
                <Link to="/admin" onClick={() => setOpen(false)} className="flex items-center justify-center gap-2 rounded border border-line px-3 py-3 text-base text-muted transition-colors hover:border-neon hover:text-neon">
                  <ShieldCheck aria-hidden className="h-4 w-4" /> 後台
                </Link>
              </li>
              ) : null}
            </ul>
          </nav>
        ) : null}
      </header>

      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <Outlet />
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            <span className="font-heading font-semibold text-ink">{config.nationName}</span>
            {config.nationNameEn ? (
              <span className="ml-2 font-mono text-xs">{config.nationNameEn}</span>
            ) : null}
          </p>
          <p className="flex items-center gap-4 font-mono text-xs">
            <span>© {new Date().getFullYear()} {config.code ?? 'VDR'} · Official Website</span>
            {canAdmin ? <Link to="/admin" className="text-muted transition-colors hover:text-neon">後台</Link> : null}
          </p>
        </div>
      </footer>
    </div>
  );
}
