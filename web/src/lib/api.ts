import { useQuery } from '@tanstack/react-query';
import type {
  Announcement,
  CustomPage,
  DiplomaticRelation,
  FormTemplate,
  NationalSymbol,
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
