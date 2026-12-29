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
  anthemTitle?: string | null;
  anthemAltTitle?: string | null;
  anthemUrl?: string | null;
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
  isUrgent?: boolean;
  documentNo?: string;
  content?: string;
  body?: string;
  publishedAt?: string;
  createdAt?: string;
  /** Admin-only fields (present on /api/admin/announcements). */
  edited?: boolean;
  discordSynced?: boolean;
  discordMessageId?: string | null;
  discordText?: string | null;
  attachments?: AnnouncementAttachment[];
}

export const ANNOUNCEMENT_CATEGORIES = ['公告', '政策', '活動', '外交', '建交', '其他'] as const;

export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

/** Where an announcement is published / deleted: site, Discord, or both. */
export type PublishTarget = 'site' | 'discord' | 'both';
export type DeleteScope = PublishTarget;

export interface AnnouncementInput {
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  isUrgent: boolean;
  publisher: string;
  publishingUnit: string;
  announcingUnit: string;
  attachments: AnnouncementAttachment[];
  /** Manually edited Discord preview; null = auto-generated. */
  discordText?: string | null;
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
  username?: string | null;
  globalName?: string | null;
  discriminator?: string | null;
  banner?: string | null;
  accentColor?: number | null;
  locale?: string | null;
  verified?: boolean | null;
  mfaEnabled?: boolean | null;
  premiumType?: number | null;
  publicFlags?: number | null;
  createdAt?: string;
  updatedAt?: string;
  lastLoginAt?: string | null;
  _count?: { submissions: number };
  travelerRecord?: { id: string; name: string; residencePermitNo?: string | null; status: string } | null;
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
  /** Flag thumbnail data URL; null/absent = globe icon. */
  flagImage?: string | null;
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
  /** files fields only: maximum number of uploaded images. */
  maxFiles?: number;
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
  nameField?: string | null;
  discordField?: string | null;
  fields: FormField[];
}

/* ---- Phase 4-6 additions ---- */

export interface NationalSymbolFull extends NationalSymbol {
  sortOrder?: number;
}

export interface WikiEntryFull extends WikiEntry {
  sortOrder?: number;
}

export interface DiplomaticRelationFull extends DiplomaticRelation {
  sortOrder?: number;
}

export interface CustomPageFull extends CustomPage {
  published?: boolean;
  showInNav?: boolean;
  sortOrder?: number;
}

export interface SiteConfigFull extends SiteConfig {
  discordChannelId?: string | null;
}

export interface FormTemplateFull extends FormTemplate {
  nameField?: string | null;
  discordField?: string | null;
  standalone?: boolean;
  published?: boolean;
  sortOrder?: number;
  _count?: { submissions: number };
}

export const SUBMISSION_STATUSES = ['待審核', '審核中', '已通過', '已駁回'] as const;

export interface UploadedFileAnswer {
  key: string;
  name: string;
  size: number;
  contentType?: string;
}

export interface FormSubmission {
  id: string;
  templateId: string;
  formSlug: string;
  applicantName: string;
  discordHandle: string;
  answers: Record<string, unknown>;
  status: string;
  adminNote?: string | null;
  rejectedAt?: string | null;
  reapplyAt?: string | null;
  createdAt: string;
  updatedAt: string;
  template?: { title: string; slug: string; fields: FormField[] };
}

export interface DiscordMemberRow {
  id: string;
  discordId: string;
  displayName: string;
  note?: string | null;
  boundUser?: {
    discordId: string; discordName: string; username?: string | null; globalName?: string | null;
    discriminator?: string | null; avatar?: string | null; banner?: string | null; locale?: string | null;
    verified?: boolean | null; mfaEnabled?: boolean | null; premiumType?: number | null; role?: string;
    createdAt?: string; lastLoginAt?: string | null; _count?: { submissions: number };
  } | null;
  roleIds: string[];
}

export interface DiscordRoleRow {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  permissions: string[];
}

export const TRAVELER_STATUSES = ['已入境', '已離境'] as const;

export interface BoundUser {
  id: string;
  discordId: string;
  discordName: string;
  avatar?: string | null;
}

export interface BindableUser extends BoundUser {
  travelerRecord?: { id: string; name: string } | null;
}

export interface TravelerRecord {
  id: string;
  name: string;
  discordHandle?: string | null;
  discordId?: string | null;
  nationality?: string | null;
  origin?: string | null;
  residencePermitNo?: string | null;
  entryDate: string;
  exitDate?: string | null;
  status: string;
  note?: string | null;
  source: string;
  sourceSubmissionId?: string | null;
  boundUserId?: string | null;
  boundUser?: BoundUser | null;
  createdByDiscordId: string;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MembersResponse {
  users: AdminUser[];
  members: DiscordMemberRow[];
  roles: DiscordRoleRow[];
}

export interface TravelerStatusLookup {
  found: boolean;
  verified?: boolean;
  tokenChecked?: boolean;
  fullName?: string;
  discordHandle?: string | null;
  discordId?: string | null;
  residencePermitNo?: string | null;
  note?: string | null;
  boundUser?: {
    discordId: string; discordName: string; username?: string | null; globalName?: string | null;
    discriminator?: string | null; avatar?: string | null; banner?: string | null; locale?: string | null;
    verified?: boolean | null; mfaEnabled?: boolean | null; premiumType?: number | null; role?: string;
    createdAt?: string; lastLoginAt?: string | null; _count?: { submissions: number };
  } | null;
  name?: string;
  nationality?: string | null;
  origin?: string | null;
  status?: string;
  entryDate?: string;
  exitDate?: string | null;
}

export interface MyTravelerStatus {
  bound: boolean;
  record: {
    name: string;
    residencePermitNo?: string | null;
    nationality?: string | null;
    origin?: string | null;
    status: string;
    entryDate: string;
    exitDate?: string | null;
  } | null;
}

export interface CitizenPassport {
  id: string;
  citizenId: string;
  passportNo: string;
  status: string;
  issuedAt: string;
  revokedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenRecord {
  id: string;
  name: string;
  discordHandle?: string | null;
  discordId?: string | null;
  nationality?: string | null;
  note?: string | null;
  idCardNo?: string | null;
  idCardStatus?: string;
  boundUserId?: string | null;
  boundUser?: BoundUser | null;
  passports: CitizenPassport[];
  createdByDiscordId: string;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenBindableUser extends BoundUser {
  citizenRecord?: { id: string; name: string } | null;
}

export interface CitizenStatusLookup {
  found: boolean;
  kind?: 'id' | 'passport';
  status?: string;
  verified?: boolean;
  tokenChecked?: boolean;
  name?: string;
  nationality?: string | null;
  issuedAt?: string;
  revokedAt?: string | null;
  fullName?: string;
  discordHandle?: string | null;
  discordId?: string | null;
  note?: string | null;
  idCardNo?: string | null;
  passportNo?: string | null;
  boundUser?: TravelerStatusLookup['boundUser'];
}
