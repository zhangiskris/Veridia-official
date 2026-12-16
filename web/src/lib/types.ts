/** API shapes shared with the server. Optional fields are tolerated so the
 *  site still renders while the API is being built out. */

export interface SiteConfig {
  nationName: string;
  nationNameEn?: string;
  /** Short country code, e.g. "VDR". */
  code?: string;
  motto?: string | null;
  intro?: string | null;
  /** ISO date string or a free-form label. */
  foundedDate?: string | null;
  founded?: string;
  foundedAt?: string;
  discordInviteUrl?: string | null;
  discordUrl?: string;
  discordSupportUrl?: string | null;
  wikiUrl?: string | null;
}

export interface AnnouncementAttachment {
  name: string;
  url: string;
}

export interface Announcement {
  id: string | number;
  title: string;
  category?: string;
  publisher?: string;
  publishingUnit?: string;
  announcingUnit?: string;
  pinned?: boolean;
  documentNo?: string;
  content?: string;
  body?: string;
  publishedAt?: string;
  createdAt?: string;
  /** Admin-only fields (present on /api/admin/announcements). */
  edited?: boolean;
  discordSynced?: boolean;
  discordMessageId?: string | null;
  attachments?: AnnouncementAttachment[];
}

export const ANNOUNCEMENT_CATEGORIES = ['公告', '政策', '活動', '外交', '其他'] as const;

export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

/** Where an announcement is published / deleted: site, Discord, or both. */
export type PublishTarget = 'site' | 'discord' | 'both';
export type DeleteScope = PublishTarget;

export interface AnnouncementInput {
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  publisher: string;
  publishingUnit: string;
  announcingUnit: string;
  attachments: AnnouncementAttachment[];
  /** Create only. */
  publishTarget?: PublishTarget;
}

export interface CreateAnnouncementResponse {
  announcement: Announcement;
  /** Present when publishTarget includes Discord; shape owned by the server. */
  discord?: unknown;
}

/** Admin permission names; 'all' grants everything. */
export type Permission =
  | 'announcements'
  | 'submissions'
  | 'wiki'
  | 'symbols'
  | 'settings'
  | 'pages'
  | 'diplomacy'
  | 'members'
  | 'all';

export interface AdminUser {
  id: string | number;
  discordId: string;
  discordName: string;
  /** Full URL or a Discord avatar hash. */
  avatar?: string | null;
  email?: string | null;
  role?: string | null;
}

export interface MeResponse {
  user: AdminUser;
  permissions: string[];
}

export interface NationalSymbol {
  id: string | number;
  name: string;
  type?: string;
  category?: string;
  description?: string | null;
  meaning?: string | null;
  imageUrl?: string;
  url?: string;
}

export interface WikiEntry {
  id: string | number;
  title: string;
  slug?: string;
  category?: string;
  subtitle?: string | null;
  establishedDate?: string | null;
  summary?: string | null;
  content?: string;
  sourceUrl?: string | null;
  updatedAt?: string;
}

export interface DiplomaticRelation {
  id: string | number;
  countryName: string;
  /** Tolerated alias if the API ever renames it. */
  country?: string;
  countryEn?: string;
  visaStatus?: string;
  status?: string;
  note?: string;
  establishedAt?: string;
}

export type PageBlockType = 'text' | 'file' | 'link';

export interface PageBlock {
  id?: string | number;
  type: PageBlockType;
  /** text blocks */
  text?: string;
  content?: string;
  heading?: string;
  /** file / link blocks */
  label?: string;
  title?: string;
  url?: string;
  href?: string;
  fileName?: string;
  description?: string;
}

export interface CustomPage {
  id: string | number;
  slug: string;
  title: string;
  subtitle?: string | null;
  description?: string;
  blocks: PageBlock[];
}

export type FormFieldType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'checkboxes'
  | 'email'
  | 'date'
  | 'files';

export interface FormFieldOption {
  label: string;
  value: string;
}

export interface FormField {
  id?: string | number;
  /** Field key as stored by the server; `name` tolerated as an alias. */
  key?: string;
  name?: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  placeholder?: string;
  helpText?: string;
  description?: string;
  options?: Array<string | FormFieldOption>;
}

export interface FormTemplate {
  id: string | number;
  slug: string;
  title: string;
  name?: string;
  english?: string | null;
  category?: string | null;
  description?: string | null;
  intro?: string | null;
  fields: FormField[];
}
