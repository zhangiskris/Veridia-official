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

/** National anthem defaults, used whenever the site config leaves them blank. */
export const DEFAULT_ANTHEM = {
  title: '自由之風的吹拂',
  altTitle: '頌我那繁星照耀之土地',
  url: 'https://www.micropedia.site/images/c/c6/%E8%99%9B%E5%A2%83%E6%B0%91%E4%B8%BB%E5%85%B1%E5%92%8C%E5%9C%8B%E5%9C%8B%E6%AD%8C.mp3',
} as const;

/** Shown whenever the API is unreachable, so the site never renders blank. */
export const FALLBACK_CONFIG: SiteConfig = {
  nationName: '虛境民主共和國',
  nationNameEn: 'Veridia Democratic Republic',
  code: 'VDR',
  // TODO: replace with the official motto once it is confirmed.
  motto: 'TODO：國家格言待定',
  intro:
    '歡迎來到虛境民主共和國（VDR）官方網站。本站彙整國家公告、百科、邦交資訊與申請表單；API 尚未連線時，將顯示預設內容。',
  anthemTitle: DEFAULT_ANTHEM.title,
  anthemAltTitle: DEFAULT_ANTHEM.altTitle,
  anthemUrl: DEFAULT_ANTHEM.url,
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


/* ------------------------------------------------------------------ */
/* Stale-while-revalidate cache for public data: render the last      */
/* successful response from localStorage immediately, refetch in the  */
/* background. First visit falls back to a small built-in snapshot.   */
/* ------------------------------------------------------------------ */

const CACHE_PREFIX = 'vdr-cache-v1:';

function readCache<T>(key: string): T | undefined {
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Quota exceeded (e.g. symbol data URIs) — cache is best-effort.
  }
}

async function cachedFetch<T>(key: string, path: string): Promise<T> {
  const data = await fetchJson<T>(path);
  writeCache(key, data);
  return data;
}

/** initialData from cache/snapshot, marked stale so it revalidates at once. */
function swr<T>(key: string, snapshot: T) {
  return {
    initialData: () => readCache<T>(key) ?? snapshot,
    initialDataUpdatedAt: 0,
  };
}

const SNAPSHOT_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'snapshot-1',
    title: '虛境民主共和國官方網站啟用公告（範例）',
    documentNo: '虛外字第 1 號',
    category: '公告',
    content: '本公告為範例資料。虛境民主共和國官方網站正式啟用，相關資訊將陸續公布於本站。',
    publisher: '外交部',
    pinned: true,
  },
];

const SNAPSHOT_SYMBOLS: NationalSymbol[] = [
  { id: 'snapshot-flag', name: '蒼藍旭日科技旗', category: '國旗', description: '蒼藍旭日科技旗，虛境民主共和國國旗。' },
  { id: 'snapshot-emblem', name: '虛境民主共和國國徽', category: '國徽', description: '虛境民主共和國國徽。' },
];

const SNAPSHOT_WIKI: WikiEntry[] = [
  {
    id: 'snapshot-wiki',
    title: '虛境民主共和國',
    category: '國家概覽',
    subtitle: 'Veridia',
    summary: '虛境民主共和國（Veridia）為網路微國家。',
    content: '虛境民主共和國（Veridia）為網路微國家，官方網站彙整公告、百科、邦交資訊與申請表單。',
  },
];

const SNAPSHOT_FORMS: FormTemplate[] = [
  { id: 'snapshot-citizen', slug: 'citizen', title: '公民申請', category: '公民事務', description: '申請成為虛境民主共和國公民。', fields: [] },
  { id: 'snapshot-nationality', slug: 'nationality', title: '國籍申請', category: '公民事務', description: '申請取得或變更虛境民主共和國國籍。', fields: [] },
  { id: 'snapshot-diplomacy', slug: 'diplomacy', title: '外交建交申請', category: '外交事務', description: '其他國家或組織申請與虛境民主共和國建立外交關係。', fields: [] },
  { id: 'snapshot-passport', slug: 'passport', title: '護照申請', category: '公民事務', description: '公民申請核發虛境民主共和國護照。', fields: [] },
  { id: 'snapshot-official', slug: 'official', title: '官員任職申請', category: '人事事務', description: '申請擔任政府部門或機關職務。', fields: [] },
  { id: 'snapshot-feedback', slug: 'feedback', title: '意見陳情', category: '陳情', description: '向政府提出意見、建議或陳情。', fields: [] },
];

const queryOptions = {
  retry: 1,
  staleTime: 60_000,
} as const;

export function useSiteConfig() {
  const query = useQuery({
    queryKey: ['site-config'],
    queryFn: () => cachedFetch<SiteConfig>('site-config', '/api/site-config'),
    ...queryOptions,
    ...swr<SiteConfig>('site-config', FALLBACK_CONFIG),
  });
  return { ...query, config: query.data ?? FALLBACK_CONFIG, isFallback: !query.data };
}

export function useAnnouncements() {
  const query = useQuery({
    queryKey: ['announcements'],
    queryFn: async () =>
      asList<Announcement>(await cachedFetch('announcements', '/api/announcements')),
    ...queryOptions,
    ...swr<Announcement[]>('announcements', SNAPSHOT_ANNOUNCEMENTS),
  });
  return { ...query, items: query.data ?? [] };
}

export function useSymbols() {
  const query = useQuery({
    queryKey: ['symbols'],
    queryFn: async () =>
      asList<NationalSymbol>(await cachedFetch('symbols', '/api/symbols')),
    ...queryOptions,
    ...swr<NationalSymbol[]>('symbols', SNAPSHOT_SYMBOLS),
  });
  return { ...query, items: query.data ?? [] };
}

export function useWiki() {
  const query = useQuery({
    queryKey: ['wiki'],
    queryFn: async () => asList<WikiEntry>(await cachedFetch('wiki', '/api/wiki')),
    ...queryOptions,
    ...swr<WikiEntry[]>('wiki', SNAPSHOT_WIKI),
  });
  return { ...query, items: query.data ?? [] };
}

export function useAllies() {
  const query = useQuery({
    queryKey: ['allies'],
    queryFn: async () =>
      asList<DiplomaticRelation>(await cachedFetch('allies', '/api/allies')),
    ...queryOptions,
    ...swr<DiplomaticRelation[]>('allies', []),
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
    queryFn: async () => asList<FormTemplate>(await cachedFetch('forms', '/api/forms')),
    ...queryOptions,
    ...swr<FormTemplate[]>('forms', SNAPSHOT_FORMS),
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

/** Login URL that returns to a same-site path after OAuth (server validates). */
export function discordLoginUrl(returnTo?: string): string {
  return returnTo
    ? `${DISCORD_LOGIN_URL}?returnTo=${encodeURIComponent(returnTo)}`
    : DISCORD_LOGIN_URL;
}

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
  logout: () => adminFetch<unknown>('/api/auth/logout', { method: 'POST' }),
};

export function useAdminUsers(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async () => asList<AdminUser>(await adminFetch('/api/admin/users')),
    enabled,
    retry: false,
  });
}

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

/* ------------------------------------------------------------------ */
/* Phase 4-6: content CRUD, form designer, submissions, members       */
/* ------------------------------------------------------------------ */

import type {
  CustomPageFull,
  DiplomaticRelationFull,
  FormSubmission,
  FormTemplateFull,
  MembersResponse,
  NationalSymbolFull,
  SiteConfigFull,
  BindableUser,
  CitizenBindableUser,
  CitizenRecord,
  CitizenStatusLookup,
  MyTravelerStatus,
  TravelerRecord,
  TravelerStatusLookup,
  WikiEntryFull,
} from './types';

export function useNavPages() {
  return useQuery({
    queryKey: ['nav-pages'],
    queryFn: async () =>
      asList<{ slug: string; title: string }>(await fetchJson('/api/pages')),
    ...queryOptions,
  });
}

export function useUploadsConfigured() {
  return useQuery({
    queryKey: ['uploads-status'],
    queryFn: () => fetchJson<{ configured: boolean }>('/api/uploads/status'),
    ...queryOptions,
  });
}

export interface SubmitResult {
  id: string;
  status: string;
  formSlug: string;
  createdAt: string;
  queryToken: string;
}

export interface MySubmission {
  id: string;
  status: string;
  editable: boolean;
  applicantName: string;
  discordHandle: string;
  answers: Record<string, unknown>;
  adminNote?: string | null;
  rejectedAt?: string | null;
  reapplyAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MySubmissionSummary {
  id: string;
  formTitle: string;
  formSlug: string;
  status: string;
  editable: boolean;
  rejectedAt?: string | null;
  reapplyAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** All of the signed-in user's own submissions, for the status overview. */
export function useMySubmissions(enabled: boolean) {
  return useQuery({
    queryKey: ['my-submissions'],
    queryFn: async (): Promise<MySubmissionSummary[]> => {
      const data = await adminFetch<{ submissions: MySubmissionSummary[] }>('/api/my-submissions');
      return data.submissions ?? [];
    },
    enabled,
    retry: false,
  });
}

export function useMySubmission(slug: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['my-submission', slug],
    queryFn: async (): Promise<MySubmission | null> => {
      const data = await adminFetch<{ submission: MySubmission | null }>(
        `/api/forms/${encodeURIComponent(slug ?? '')}/my-submission`,
      );
      return data.submission;
    },
    enabled: Boolean(slug) && enabled,
    retry: false,
  });
}

export const publicFormsApi = {
  presign: (body: {
    formSlug: string;
    fieldKey: string;
    fileName: string;
    contentType?: string;
    size: number;
  }) =>
    adminFetch<{ url: string; key: string; expiresInSeconds: number }>(
      '/api/uploads/presign',
      jsonInit('POST', body),
    ),
  submit: (
    slug: string,
    body: { applicantName: string; discordHandle: string; answers: Record<string, unknown> },
  ) =>
    adminFetch<SubmitResult>(
      `/api/forms/${encodeURIComponent(slug)}/submissions`,
      jsonInit('POST', body),
    ),
  updateMine: (
    slug: string,
    body: { applicantName: string; discordHandle: string; answers: Record<string, unknown> },
  ) =>
    adminFetch<{ submission: MySubmission }>(
      `/api/forms/${encodeURIComponent(slug)}/my-submission`,
      jsonInit('PUT', body),
    ),
  querySubmission: (id: string, token: string) =>
    adminFetch<{
      id: string;
      formTitle: string;
      formSlug: string;
      applicantName: string;
      status: string;
      adminNote?: string | null;
      rejectedAt?: string | null;
      reapplyAt?: string | null;
      createdAt: string;
      updatedAt: string;
    }>(`/api/submissions/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`),
};

/** Generic admin CRUD client for the Phase 4 content resources. */
export function adminCrud<T>(resource: string) {
  return {
    list: async (): Promise<T[]> =>
      asList<T>(await adminFetch(`/api/admin/${resource}`)),
    create: (body: Record<string, unknown>) =>
      adminFetch<T>(`/api/admin/${resource}`, jsonInit('POST', body)),
    update: (id: string | number, body: Record<string, unknown>) =>
      adminFetch<T>(
        `/api/admin/${resource}/${encodeURIComponent(String(id))}`,
        jsonInit('PUT', body),
      ),
    remove: (id: string | number) =>
      adminFetch<unknown>(`/api/admin/${resource}/${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
      }),
  };
}

export const adminSymbolsApi = adminCrud<NationalSymbolFull>('symbols');
export const adminWikiApi = adminCrud<WikiEntryFull>('wiki');
export const adminAlliesApi = adminCrud<DiplomaticRelationFull>('allies');
export const adminPagesApi = adminCrud<CustomPageFull>('pages');
export const adminFormTemplatesApi = {
  ...adminCrud<FormTemplateFull>('forms'),
  /** Force-delete a form that has submissions; confirmTitle must match exactly. */
  forceRemove: (id: string | number, confirmTitle: string) =>
    adminFetch<{ ok: boolean; deletedSubmissions: number }>(
      `/api/admin/forms/${encodeURIComponent(String(id))}`,
      jsonInit('DELETE', { force: true, confirmTitle }),
    ),
};

export const adminSettingsApi = {
  get: () => adminFetch<SiteConfigFull>('/api/admin/settings'),
  update: (body: Record<string, unknown>) =>
    adminFetch<SiteConfigFull>('/api/admin/settings', jsonInit('PUT', body)),
};

export const adminSubmissionsApi = {
  list: async (status?: string): Promise<FormSubmission[]> =>
    asList<FormSubmission>(
      await adminFetch(
        `/api/admin/submissions${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      ),
    ),
  update: (id: string, body: { status?: string; adminNote?: string | null }) =>
    adminFetch<FormSubmission>(
      `/api/admin/submissions/${encodeURIComponent(id)}`,
      jsonInit('PUT', body),
    ),
  remove: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/submissions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  downloadUrl: (id: string, key: string) =>
    adminFetch<{ url: string; expiresInSeconds: number }>(
      `/api/admin/submissions/${encodeURIComponent(id)}/files/download-url`,
      jsonInit('POST', { key }),
    ),
};

export const adminMembersApi = {
  list: () => adminFetch<MembersResponse>('/api/admin/members'),
  setRole: (userId: string | number, role: 'admin' | 'user') =>
    adminFetch<unknown>(
      `/api/admin/members/users/${encodeURIComponent(String(userId))}/role`,
      jsonInit('PUT', { role }),
    ),
};

/** 入境旅客歸檔 (admin role only on the server). */
export const adminTravelersApi = {
  list: async (): Promise<TravelerRecord[]> =>
    asList<TravelerRecord>(await adminFetch('/api/admin/travelers')),
  create: (body: Record<string, unknown>) =>
    adminFetch<TravelerRecord>('/api/admin/travelers', jsonInit('POST', body)),
  update: (id: string, body: Record<string, unknown>) =>
    adminFetch<TravelerRecord>(
      `/api/admin/travelers/${encodeURIComponent(id)}`,
      jsonInit('PUT', body),
    ),
  setStatus: (id: string, status: string) =>
    adminFetch<TravelerRecord>(
      `/api/admin/travelers/${encodeURIComponent(id)}/status`,
      jsonInit('PATCH', { status }),
    ),
  remove: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/travelers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  importSubmission: (submissionId: string) =>
    adminFetch<TravelerRecord>(
      `/api/admin/travelers/from-submission/${encodeURIComponent(submissionId)}`,
      jsonInit('POST', {}),
    ),
  barcodeToken: (id: string) =>
    adminFetch<{ residencePermitNo: string; qrContent: string }>(
      `/api/admin/travelers/${encodeURIComponent(id)}/barcode-token`,
    ),
  rotateBarcodeToken: (id: string) =>
    adminFetch<{ residencePermitNo: string; qrContent: string }>(
      `/api/admin/travelers/${encodeURIComponent(id)}/barcode-token/rotate`,
      jsonInit('POST', {}),
    ),
  bindableUsers: async (): Promise<BindableUser[]> =>
    asList<BindableUser>(await adminFetch('/api/admin/travelers/bindable-users')),
  bind: (id: string, userId: string) =>
    adminFetch<TravelerRecord>(
      `/api/admin/travelers/${encodeURIComponent(id)}/bind`,
      jsonInit('PUT', { userId }),
    ),
  unbind: (id: string) =>
    adminFetch<TravelerRecord>(`/api/admin/travelers/${encodeURIComponent(id)}/bind`, {
      method: 'DELETE',
    }),
};

/** 前端入境狀態查詢：證號精確查詢（遮罩）/ 登入帳號綁定查詢。 */
export const travelerStatusApi = {
  lookup: (residencePermitNo: string, verifyToken?: string) =>
    adminFetch<TravelerStatusLookup>(
      '/api/traveler-status',
      jsonInit('POST', { residencePermitNo, ...(verifyToken ? { verifyToken } : {}) }),
    ),
  mine: () => adminFetch<MyTravelerStatus>('/api/my-traveler-status'),
};

/** 國民資料歸檔 (admin role only on the server). */
export const adminCitizensApi = {
  list: async (): Promise<CitizenRecord[]> =>
    asList<CitizenRecord>(await adminFetch('/api/admin/citizens')),
  create: (body: Record<string, unknown>) =>
    adminFetch<CitizenRecord>('/api/admin/citizens', jsonInit('POST', body)),
  update: (id: string, body: Record<string, unknown>) =>
    adminFetch<CitizenRecord>(
      `/api/admin/citizens/${encodeURIComponent(id)}`,
      jsonInit('PUT', body),
    ),
  remove: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/citizens/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  generateNumber: (kind: 'id' | 'passport') =>
    adminFetch<{ kind: string; number: string }>(
      `/api/admin/citizens/generate-number?kind=${kind}`,
    ),
  setIdCardStatus: (id: string, status: string) =>
    adminFetch<CitizenRecord>(
      `/api/admin/citizens/${encodeURIComponent(id)}/id-card-status`,
      jsonInit('PATCH', { status }),
    ),
  setPassportStatus: (id: string, status: string, passportId?: string) =>
    adminFetch<CitizenRecord>(
      `/api/admin/citizens/${encodeURIComponent(id)}/passport/status`,
      jsonInit('PATCH', { status, ...(passportId ? { passportId } : {}) }),
    ),
  reissuePassport: (id: string, passportNo?: string) =>
    adminFetch<CitizenRecord>(
      `/api/admin/citizens/${encodeURIComponent(id)}/passport/reissue`,
      jsonInit('POST', passportNo ? { passportNo } : {}),
    ),
  barcodeToken: (id: string, kind: 'id' | 'passport') =>
    adminFetch<{ kind: string; number: string; qrContent: string }>(
      `/api/admin/citizens/${encodeURIComponent(id)}/barcode-token?kind=${kind}`,
    ),
  rotateBarcodeToken: (id: string, kind: 'id' | 'passport') =>
    adminFetch<{ kind: string; number: string; qrContent: string }>(
      `/api/admin/citizens/${encodeURIComponent(id)}/barcode-token/rotate?kind=${kind}`,
      jsonInit('POST', {}),
    ),
  bindableUsers: async (): Promise<CitizenBindableUser[]> =>
    asList<CitizenBindableUser>(await adminFetch('/api/admin/citizens/bindable-users')),
  bind: (id: string, userId: string) =>
    adminFetch<CitizenRecord>(
      `/api/admin/citizens/${encodeURIComponent(id)}/bind`,
      jsonInit('PUT', { userId }),
    ),
  unbind: (id: string) =>
    adminFetch<CitizenRecord>(`/api/admin/citizens/${encodeURIComponent(id)}/bind`, {
      method: 'DELETE',
    }),
};

/** 前端國民證件查驗：身分證號 / 護照號查詢（遮罩）/ 掃碼 Token 全過給完整卡。 */
export const citizenStatusApi = {
  lookup: (number: string, verifyToken?: string) =>
    adminFetch<CitizenStatusLookup>(
      '/api/citizen-status',
      jsonInit('POST', { number, ...(verifyToken ? { verifyToken } : {}) }),
    ),
};
