import { useQuery } from '@tanstack/react-query';
import type {
  AdminUser,
  Announcement,
  AnnouncementInput,
  CreateAnnouncementResponse,
  CustomPage,
  DeleteScope,
  DiplomaticRelation,
  FormTemplate,
  MeResponse,
  NationalSymbol,
  Permission,
  SiteConfig,
  WikiEntry,
} from './types';

export const API_ORIGIN: string =
  import.meta.env.VITE_API_ORIGIN ?? 'http://localhost:3001';

/** Shown whenever the API is unreachable, so the site never renders blank. */
export const FALLBACK_CONFIG: SiteConfig = {
  nationName: '虛境民主共和國',
  nationNameEn: 'Veridia Democratic Republic',
  code: 'VDR',
  // TODO: replace with the official motto once it is confirmed.
  motto: 'TODO：國家格言待定',
  intro:
    '歡迎來到虛境民主共和國（VDR）官方網站。本站彙整國家公告、百科、邦交資訊與申請表單；API 尚未連線時，將顯示預設內容。',
};

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_ORIGIN}${path}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`API ${path} responded ${res.status}`);
  return (await res.json()) as T;
}

/** Accept either a bare array or a `{ data: [...] }` / `{ items: [...] }` envelope. */
function asList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data as T[];
    if (Array.isArray(record.items)) return record.items as T[];
  }
  return [];
}

const queryOptions = {
  retry: 1,
  staleTime: 60_000,
} as const;

export function useSiteConfig() {
  const query = useQuery({
    queryKey: ['site-config'],
    queryFn: () => fetchJson<SiteConfig>('/api/site-config'),
    ...queryOptions,
  });
  return { ...query, config: query.data ?? FALLBACK_CONFIG, isFallback: !query.data };
}

export function useAnnouncements() {
  const query = useQuery({
    queryKey: ['announcements'],
    queryFn: async () => asList<Announcement>(await fetchJson('/api/announcements')),
    ...queryOptions,
  });
  return { ...query, items: query.data ?? [] };
}

export function useSymbols() {
  const query = useQuery({
    queryKey: ['symbols'],
    queryFn: async () => asList<NationalSymbol>(await fetchJson('/api/symbols')),
    ...queryOptions,
  });
  return { ...query, items: query.data ?? [] };
}

export function useWiki() {
  const query = useQuery({
    queryKey: ['wiki'],
    queryFn: async () => asList<WikiEntry>(await fetchJson('/api/wiki')),
    ...queryOptions,
  });
  return { ...query, items: query.data ?? [] };
}

export function useAllies() {
  const query = useQuery({
    queryKey: ['allies'],
    queryFn: async () =>
      asList<DiplomaticRelation>(await fetchJson('/api/allies')),
    ...queryOptions,
  });
  return { ...query, items: query.data ?? [] };
}

export function useCustomPage(slug: string | undefined) {
  return useQuery({
    queryKey: ['page', slug],
    queryFn: () => fetchJson<CustomPage>(`/api/pages/${encodeURIComponent(slug ?? '')}`),
    enabled: Boolean(slug),
    ...queryOptions,
  });
}

export function useForms() {
  const query = useQuery({
    queryKey: ['forms'],
    queryFn: async () => asList<FormTemplate>(await fetchJson('/api/forms')),
    ...queryOptions,
  });
  return { ...query, items: query.data ?? [] };
}

export function useForm(slug: string | undefined) {
  return useQuery({
    queryKey: ['form', slug],
    queryFn: () => fetchJson<FormTemplate>(`/api/forms/${encodeURIComponent(slug ?? '')}`),
    enabled: Boolean(slug),
    ...queryOptions,
  });
}

/* ------------------------------------------------------------------ */
/* Admin / auth API                                                    */
/* All requests send credentials so the session cookie is included.    */
/* Server errors arrive as `{ error: string }` and are surfaced as-is. */
/* ------------------------------------------------------------------ */

export const DISCORD_LOGIN_URL = `${API_ORIGIN}/api/auth/discord/start`;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Human-readable message for any thrown value (server `{error}` included). */
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '發生未知錯誤，請稍後再試。';
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_ORIGIN}${path}`, {
      ...init,
      credentials: 'include',
      headers: { Accept: 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError('無法連線到伺服器，請確認網路後再試。', 0);
  }

  const text = await res.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    const serverError =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).error
        : undefined;
    throw new ApiError(
      typeof serverError === 'string' && serverError
        ? serverError
        : `請求失敗（HTTP ${res.status}），請稍後再試。`,
      res.status,
    );
  }
  return payload as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/** 'all' grants every permission. */
export function hasPermission(permissions: string[], needed: Permission): boolean {
  return permissions.includes('all') || permissions.includes(needed);
}

/** Avatar may be a full URL or a Discord avatar hash. */
export function avatarUrl(user: Pick<AdminUser, 'discordId' | 'avatar'>): string | null {
  if (!user.avatar) return null;
  if (/^https?:\/\//i.test(user.avatar)) return user.avatar;
  return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png`;
}

export const ME_QUERY_KEY = ['auth', 'me'] as const;

/**
 * Current session. Resolves to `null` when logged out (401) so the guard
 * can render the login card; other failures throw.
 */
export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async (): Promise<MeResponse | null> => {
      try {
        return await adminFetch<MeResponse>('/api/auth/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    retry: false,
    staleTime: 30_000,
  });
}

export const authApi = {
  requestCode: (discordId: string) =>
    adminFetch<unknown>('/api/auth/code/request', jsonInit('POST', { discordId })),
  verifyCode: (discordId: string, code: string) =>
    adminFetch<unknown>('/api/auth/code/verify', jsonInit('POST', { discordId, code })),
  logout: () => adminFetch<unknown>('/api/auth/logout', { method: 'POST' }),
};

export const ADMIN_ANNOUNCEMENTS_QUERY_KEY = ['admin', 'announcements'] as const;

export function useAdminAnnouncements(enabled = true) {
  const query = useQuery({
    queryKey: ADMIN_ANNOUNCEMENTS_QUERY_KEY,
    queryFn: async () =>
      asList<Announcement>(await adminFetch('/api/admin/announcements')),
    enabled,
    retry: false,
  });
  return { ...query, items: query.data ?? [] };
}

export const adminAnnouncementsApi = {
  create: (input: AnnouncementInput) =>
    adminFetch<CreateAnnouncementResponse>(
      '/api/admin/announcements',
      jsonInit('POST', input),
    ),
  update: (id: string | number, input: Partial<AnnouncementInput>) =>
    adminFetch<unknown>(
      `/api/admin/announcements/${encodeURIComponent(String(id))}`,
      jsonInit('PUT', input),
    ),
  publishDiscord: (id: string | number) =>
    adminFetch<unknown>(
      `/api/admin/announcements/${encodeURIComponent(String(id))}/publish-discord`,
      { method: 'POST' },
    ),
  remove: (id: string | number, scope: DeleteScope) =>
    adminFetch<unknown>(
      `/api/admin/announcements/${encodeURIComponent(String(id))}?scope=${scope}`,
      { method: 'DELETE' },
    ),
};
