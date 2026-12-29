import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  Construction,
  Files,
  Flag,
  Globe,
  Inbox,
  Loader2,
  LogOut,
  Megaphone,
  PenLine,
  RefreshCw,
  Settings,
  ShieldAlert,
  Stamp,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  ADMIN_ANNOUNCEMENTS_QUERY_KEY,
  ME_QUERY_KEY,
  authApi,
  errorMessage,
  hasPermission,
  useMe,
} from '../lib/api';
import type { Permission } from '../lib/types';
import { cn } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { AnnouncementsTab } from '../components/admin/AnnouncementsTab';
import {
  AlliesTab,
  PagesTab,
  SettingsTab,
  SymbolsTab,
  WikiTab,
} from '../components/admin/ContentTabs';
import {
  FormDesignerTab,
  MembersTab,
  SubmissionsTab,
} from '../components/admin/FormTabs';
import { ErrorNote } from '../components/admin/fields';
import { TravelersTab } from '../components/admin/TravelersTab';
import { UsersTab } from '../components/admin/UsersTab';
import { CitizensTab } from '../components/admin/CitizensTab';
import { LoginCard } from '../components/admin/LoginCard';

const PERMISSION_LABELS: Record<string, string> = {
  announcements: '公告',
  submissions: '表單',
  wiki: '百科',
  symbols: '國家象徵',
  settings: '網站設定',
  pages: '子頁面',
  diplomacy: '邦交國',
  members: '成員',
  all: '全部權限',
};

interface AdminTab {
  id: string;
  label: string;
  permission: Permission;
  icon: typeof Megaphone;
  description: string;
  /** Visible only to role = admin (not permission holders / officers). */
  adminOnly?: boolean;
}

const TABS: AdminTab[] = [
  {
    id: 'announcements',
    label: '公告管理',
    permission: 'announcements',
    icon: Megaphone,
    description: '建立、編輯公告，並同步發布至 Discord。',
  },
  {
    id: 'diplomacy',
    label: '邦交國',
    permission: 'diplomacy',
    icon: Globe,
    description: '維護邦交國名單與外交狀態。',
  },
  {
    id: 'submissions',
    label: '申請表單',
    permission: 'submissions',
    icon: Inbox,
    description: '檢視與處理表單提交回覆。',
  },
  {
    id: 'travelers',
    label: '入境旅客歸檔',
    permission: 'all',
    icon: Stamp,
    description: '管理員專屬的入境旅客名單。',
    adminOnly: true,
  },
  {
    id: 'citizens',
    label: '國民資料歸檔',
    permission: 'all',
    icon: ShieldAlert,
    description: '管理員專屬的國民名單、身分證與護照核發。',
    adminOnly: true,
  },
  {
    id: 'users',
    label: 'Discord 登入用戶',
    permission: 'all',
    icon: Users,
    description: '已透過 Discord 帳號登入官網的人。',
    adminOnly: true,
  },
  {
    id: 'form-design',
    label: '表單設計',
    permission: 'submissions',
    icon: PenLine,
    description: '設計與調整申請表單欄位。',
  },
  {
    id: 'wiki',
    label: '百科條目',
    permission: 'wiki',
    icon: BookOpen,
    description: '編輯國家百科條目。',
  },
  {
    id: 'symbols',
    label: '國家象徵',
    permission: 'symbols',
    icon: Flag,
    description: '維護國旗、國徽等國家象徵。',
  },
  {
    id: 'settings',
    label: '網站設定',
    permission: 'settings',
    icon: Settings,
    description: '調整網站名稱、格言與基本資訊。',
  },
  {
    id: 'pages',
    label: '子頁面',
    permission: 'pages',
    icon: Files,
    description: '建立與編輯自訂子頁面。',
  },
  {
    id: 'members',
    label: '成員與身分組',
    permission: 'members',
    icon: Users,
    description: '管理後台成員與其權限。',
  },
];

function PlaceholderTab({ tab }: { tab: AdminTab }) {
  const Icon = tab.icon;
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Icon className="size-8 text-neon" aria-hidden />
      <p className="font-heading text-xl font-bold">{tab.label}</p>
      <Badge>
        <Construction className="size-3" aria-hidden />
        即將推出
      </Badge>
      <p className="max-w-md text-sm leading-relaxed text-muted">{tab.description}</p>
    </Card>
  );
}

export function AdminPage() {
  const queryClient = useQueryClient();
  const me = useMe();
  const [selectedTabId, setSelectedTabId] = useState<string | null>(null);

  const logout = useMutation({
    mutationFn: () => authApi.logout(),
    onSuccess: () => {
      queryClient.setQueryData(ME_QUERY_KEY, null);
      queryClient.removeQueries({ queryKey: ADMIN_ANNOUNCEMENTS_QUERY_KEY });
      setSelectedTabId(null);
    },
  });

  if (me.isPending) {
    return (
      <div>
        <PageHeading eyebrow="Admin" title="發布後台" />
        <LoadingState label="確認登入狀態中…" />
      </div>
    );
  }

  if (me.isError) {
    return (
      <div>
        <PageHeading eyebrow="Admin" title="發布後台" />
        <FadeUp>
          <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-6 py-12 text-center">
            <WifiOff className="size-8 text-muted" aria-hidden />
            <p className="font-heading text-xl font-bold">無法確認登入狀態</p>
            <ErrorNote message={errorMessage(me.error)} />
            <Button variant="outline" onClick={() => void me.refetch()} disabled={me.isFetching}>
              <RefreshCw className={cn(me.isFetching && 'animate-spin')} aria-hidden />
              重試
            </Button>
          </Card>
        </FadeUp>
      </div>
    );
  }

  if (!me.data) {
    return (
      <div>
        <PageHeading eyebrow="Admin" title="發布後台" />
        <FadeUp>
          <LoginCard />
        </FadeUp>
      </div>
    );
  }

  const { user, permissions } = me.data;
  const visibleTabs = TABS.filter((tab) =>
    tab.adminOnly
      ? user.role === 'admin'
      : hasPermission(permissions, tab.permission) ||
        (tab.id === 'members' && hasPermission(permissions, 'settings')),
  );
  const activeTab = visibleTabs.find((tab) => tab.id === selectedTabId) ?? visibleTabs[0];

  return (
    <div>
      {/* Base44-style admin header */}
      <div className="mb-8">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 py-2 text-base text-muted transition-colors hover:text-neon"
          >
            <ArrowLeft className="size-5" aria-hidden />
            返回官網
          </Link>
          <button
            type="button"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="inline-flex items-center gap-2 py-2 text-base text-muted transition-colors hover:text-neon disabled:opacity-50"
          >
            {logout.isPending ? (
              <Loader2 className="size-5 animate-spin" aria-hidden />
            ) : (
              <LogOut className="size-5" aria-hidden />
            )}
            登出
          </button>
        </div>
        <h1 className="mt-4 font-heading text-5xl font-black tracking-wide sm:text-6xl">
          發布後台
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted">
          你目前可使用的功能由身分組決定；需要調整請洽具備「成員與身分組」權限的管理員。
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-base">
            登入身分：<span className="font-semibold text-neon">{user.discordName}</span>
            {user.role ? <Badge className="ml-2">{user.role}</Badge> : null}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {permissions.length > 0 ? (
              permissions.map((permission) => (
                <Badge key={permission} variant="secondary">
                  {PERMISSION_LABELS[permission] ?? permission}
                </Badge>
              ))
            ) : (
              <Badge variant="secondary">無任何權限</Badge>
            )}
          </div>
        </div>
        {logout.isError ? (
          <div className="mt-4">
            <ErrorNote message={errorMessage(logout.error)} />
          </div>
        ) : null}
      </div>

      {visibleTabs.length === 0 || !activeTab ? (
        <FadeUp>
          <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <ShieldAlert className="size-8 text-red-300" aria-hidden />
            <p className="font-heading text-xl font-bold">拒絕存取</p>
            <p className="max-w-md text-sm leading-relaxed text-muted">
              你的帳號目前沒有任何後台權限。如需存取，請聯繫管理員為你開通權限。
            </p>
          </Card>
        </FadeUp>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="後台功能"
            className="mb-8 flex flex-wrap gap-1.5 rounded-lg bg-panel p-2"
          >
            {visibleTabs.map((tab) => {
              const active = tab.id === activeTab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedTabId(tab.id)}
                  className={cn(
                    'inline-flex items-center whitespace-nowrap rounded-md px-4 py-2.5 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70',
                    active
                      ? 'bg-[#1d2427] text-ink shadow-[inset_0_0_0_1px_rgba(94,232,221,0.25)]'
                      : 'text-muted hover:bg-white/5 hover:text-ink',
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div role="tabpanel" aria-label={activeTab.label}>
            {activeTab.id === 'announcements' ? (
              <AnnouncementsTab />
            ) : activeTab.id === 'diplomacy' ? (
              <AlliesTab />
            ) : activeTab.id === 'submissions' ? (
              <SubmissionsTab />
            ) : activeTab.id === 'travelers' && user.role === 'admin' ? (
              <TravelersTab />
            ) : activeTab.id === 'citizens' && user.role === 'admin' ? (
              <CitizensTab />
            ) : activeTab.id === 'users' && user.role === 'admin' ? (
              <UsersTab />
            ) : activeTab.id === 'form-design' ? (
              <FormDesignerTab />
            ) : activeTab.id === 'wiki' ? (
              <WikiTab />
            ) : activeTab.id === 'symbols' ? (
              <SymbolsTab />
            ) : activeTab.id === 'settings' ? (
              <SettingsTab />
            ) : activeTab.id === 'pages' ? (
              <PagesTab />
            ) : activeTab.id === 'members' ? (
              <MembersTab permissions={permissions} />
            ) : (
              <PlaceholderTab tab={activeTab} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
