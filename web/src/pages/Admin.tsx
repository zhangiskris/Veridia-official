import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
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
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  ADMIN_ANNOUNCEMENTS_QUERY_KEY,
  ME_QUERY_KEY,
  authApi,
  avatarUrl,
  errorMessage,
  hasPermission,
  useMe,
} from '../lib/api';
import type { AdminUser, Permission } from '../lib/types';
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
    label: '邦交國管理',
    permission: 'diplomacy',
    icon: Globe,
    description: '維護邦交國名單與外交狀態。',
  },
  {
    id: 'submissions',
    label: '表單回覆',
    permission: 'submissions',
    icon: Inbox,
    description: '檢視與處理表單提交回覆。',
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
    label: '百科管理',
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
    label: '子頁面管理',
    permission: 'pages',
    icon: Files,
    description: '建立與編輯自訂子頁面。',
  },
  {
    id: 'members',
    label: '成員與權限',
    permission: 'members',
    icon: Users,
    description: '管理後台成員與其權限。',
  },
];

function UserAvatar({ user }: { user: AdminUser }) {
  const [failed, setFailed] = useState(false);
  const src = avatarUrl(user);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${user.discordName} 的頭像`}
        className="size-14 shrink-0 rounded border border-line object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="flex size-14 shrink-0 items-center justify-center rounded border border-neon/40 bg-neon/10">
      <User className="size-7 text-neon" aria-hidden />
    </span>
  );
}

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
        <PageHeading eyebrow="Admin" title="管理後台" />
        <LoadingState label="確認登入狀態中…" />
      </div>
    );
  }

  if (me.isError) {
    return (
      <div>
        <PageHeading eyebrow="Admin" title="管理後台" />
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
        <PageHeading eyebrow="Admin" title="管理後台" />
        <FadeUp>
          <LoginCard
            onLoggedIn={async () => {
              const result = await me.refetch();
              return Boolean(result.data);
            }}
          />
        </FadeUp>
      </div>
    );
  }

  const { user, permissions } = me.data;
  const visibleTabs = TABS.filter(
    (tab) =>
      hasPermission(permissions, tab.permission) ||
      (tab.id === 'members' && hasPermission(permissions, 'settings')),
  );
  const activeTab = visibleTabs.find((tab) => tab.id === selectedTabId) ?? visibleTabs[0];

  return (
    <div>
      <PageHeading eyebrow="Admin" title="管理後台" />

      {/* Current user */}
      <FadeUp>
        <Card className="mb-6 px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <UserAvatar user={user} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate font-heading text-lg font-bold">{user.discordName}</p>
                {user.role ? <Badge>{user.role}</Badge> : null}
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-muted">
                Discord ID：{user.discordId}
                {user.email ? ` · ${user.email}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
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
            <Button
              variant="outline"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
            >
              {logout.isPending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <LogOut aria-hidden />
              )}
              登出
            </Button>
          </div>
          {logout.isError ? (
            <div className="mt-3">
              <ErrorNote message={errorMessage(logout.error)} />
            </div>
          ) : null}
        </Card>
      </FadeUp>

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
            className="-mx-4 mb-6 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          >
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const active = tab.id === activeTab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedTabId(tab.id)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70',
                    active
                      ? 'border-neon/60 bg-neon/10 text-neon shadow-neon'
                      : 'border-line text-muted hover:border-neon/40 hover:text-ink',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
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
