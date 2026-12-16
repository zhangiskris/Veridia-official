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
