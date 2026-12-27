import { useEffect, useRef, useState, type FormEvent} from 'react';
import { useMutation, useQueryClient} from '@tanstack/react-query';
import {
Check,
Copy,
Loader2,
ImagePlus,
Megaphone,
MessageCircle,
Paperclip,
Pencil,
Pin,
Plus,
RefreshCw,
Send,
Siren,
Trash2,
X,
} from 'lucide-react';
import {
ADMIN_ANNOUNCEMENTS_QUERY_KEY,
adminAnnouncementsApi,
errorMessage,
useAdminAnnouncements,
} from '../../lib/api';
import {
ANNOUNCEMENT_CATEGORIES,
type Announcement,
type AnnouncementAttachment,
type AnnouncementInput,
type DeleteScope,
type PublishTarget,
} from '../../lib/types';
import { cn, formatDate} from '../../lib/utils';
import { EmptyState, LoadingState} from '../States';
import { Badge} from '../ui/badge';
import { Button} from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle} from '../ui/card';
import { ErrorNote, Field, Modal, NoticeBanner, inputClass, selectClass, type Notice} from './fields';

const MAX_ATTACHMENTS = 5;
const MAX_IMAGE_DATA_URL = 2_800_000; // ~2MB binary after base64

/** Resize to max 1600px long edge and re-encode as JPEG so the data URI stays small. */
async function fileToDataUrl(file: File): Promise<string> {
const bitmap = await createImageBitmap(file);
let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
for (let attempt = 0; attempt < 4; attempt += 1) {
const canvas = document.createElement('canvas');
canvas.width = Math.max(1, Math.round(bitmap.width * scale));
canvas.height = Math.max(1, Math.round(bitmap.height * scale));
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('canvas unavailable');
ctx.fillStyle = '#ffffff';
ctx.fillRect(0, 0, canvas.width, canvas.height);
ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
const url = canvas.toDataURL('image/jpeg', 0.85 - attempt * 0.12);
if (url.length <= MAX_IMAGE_DATA_URL) return url;
scale *= 0.7;
}
throw new Error('image too large');
}

function isDataImage(url: string): boolean {
return url.startsWith('data:image/');
}

const DIVIDER = '= '.repeat(19) + '=';

const PUBLISH_TARGET_LABELS: Record<PublishTarget, string> = {
site: '僅發布至網站',
discord: '僅發布至 Discord',
both: '網站與 Discord 同步發布',
};

const DELETE_SCOPE_LABELS: Record<DeleteScope, string> = {
site: '僅刪除網站公告',
discord: '僅刪除 Discord 訊息',
both: '網站與 Discord 一併刪除',
};

const DELETE_SCOPE_HINTS: Record<DeleteScope, string> = {
site: '網站公告將被刪除，Discord 上的訊息會保留。',
discord: 'Discord 上的訊息將被刪除，網站公告會保留。',
both: '網站公告與 Discord 訊息都會被刪除。',
};

interface Draft {
title: string;
content: string;
category: string;
/** 建交公告的對方國家名（僅表單用，代入模板內文，不另外存欄位）。 */
allyCountry: string;
pinned: boolean;
isUrgent: boolean;
publisher: string;
publishingUnit: string;
announcingUnit: string;
attachments: AnnouncementAttachment[];
publishTarget: PublishTarget;
/** Manually edited Discord preview text; null = auto-generated from fields. */
discordText: string | null;
}

const EMPTY_DRAFT: Draft = {
title: '',
content: '',
category: '公告',
allyCountry: '',
pinned: false,
isUrgent: false,
publisher: '',
publishingUnit: '',
announcingUnit: '',
attachments: [],
publishTarget: 'both',
discordText: null,
};


const DIPLOMATIC_TEMPLATE_RE =
/^## 我國於西元 (\d{4}) 年 (\d{1,2}) 月 (\d{1,2}) 日 正式與 (.+?) 建交，願貴我國國泰民安，兩國友誼長存。$/;

function taipeiToday(): { year: string; month: string; day: string } {
const parts = new Intl.DateTimeFormat('en-CA', {
timeZone: 'Asia/Taipei',
year: 'numeric',
month: '2-digit',
day: '2-digit',
}).formatToParts(new Date());
const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
return { year: get('year'), month: String(Number(get('month'))), day: String(Number(get('day'))) };
}

/** 建交公告模板；日期預設今天（台北時間），可沿用既有模板的日期。 */
function diplomaticTemplate(country: string, date = taipeiToday()): string {
return `## 我國於西元 ${date.year} 年 ${date.month} 月 ${date.day} 日 正式與 ${country.trim() || '某個國家'} 建交，願貴我國國泰民安，兩國友誼長存。`;
}

function parseDiplomaticTemplate(content: string): { country: string; date: { year: string; month: string; day: string } } | null {
const match = content.trim().match(DIPLOMATIC_TEMPLATE_RE);
if (!match) return null;
return {
country: match[4] === '某個國家' ? '' : match[4],
date: { year: match[1], month: match[2], day: match[3] },
};
}

function draftFrom(item: Announcement): Draft {
return {
title: item.title?? '',
content: item.content?? item.body?? '',
category: item.category?? '公告',
allyCountry: parseDiplomaticTemplate(item.content?? item.body?? '')?.country ?? '',
pinned: Boolean(item.pinned),
isUrgent: Boolean(item.isUrgent),
publisher: item.publisher?? '',
publishingUnit: item.publishingUnit?? '',
announcingUnit: item.announcingUnit?? '',
attachments: (item.attachments?? []).map((a) => ({ name: a.name, url: a.url})),
publishTarget: 'both',
discordText: item.discordText?? null,
};
}

/** The exact message format posted to Discord. */
function discordPreview(draft: Draft, documentNo?: string): string {
const docNo = documentNo
? documentNo.includes('虛外字')
? documentNo.replace(/\s*號$/, ' 號')
: `虛外字第 ${documentNo} 號`
: '虛外字第 YYYYMMDD-NN 號';
const title = draft.isUrgent? '【VDR國家重要公告】': '【VDR國家發展公告】';
return [
`# __**${title}**__`,
'',
`條約編號：${docNo}`,
DIVIDER,
'',
draft.content.trim() || '（公告內容）',
'',
DIVIDER,
'',
`發布者：${draft.publisher.trim() || '（未填）'}`,
`發布單位：${draft.publishingUnit.trim() || '（未填）'}`,
`公告單位：${draft.announcingUnit.trim() || '（未填）'}`,
].join('\n');
}

/** Extract a failure message from the create response's `discord` field, if any. */
function discordFailure(discord: unknown): string | null {
if (discord === false) return 'Discord 同步失敗';
if (discord && typeof discord === 'object') {
const record = discord as Record<string, unknown>;
if (typeof record.error === 'string' && record.error) return record.error;
if (record.ok === false) return 'Discord 同步失敗';
}
return null;
}

export function AnnouncementsTab() {
const queryClient = useQueryClient();
const announcements = useAdminAnnouncements();

const [notice, setNotice] = useState<Notice | null>(null);
const [formOpen, setFormOpen] = useState(false);
const [editing, setEditing] = useState<Announcement | null>(null);
const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
const [formError, setFormError] = useState<string | null>(null);
const [deletingId, setDeletingId] = useState<string | number | null>(null);
const [deleteScope, setDeleteScope] = useState<DeleteScope>('both');
const [copied, setCopied] = useState(false);
const [templateNotice, setTemplateNotice] = useState<string | null>(null);

// Auto-dismiss success notices; errors stay until dismissed.
useEffect(() => {
if (notice?.kind!== 'success') return;
const timer = window.setTimeout(() => setNotice(null), 6000);
return () => window.clearTimeout(timer);
}, [notice]);

function invalidate() {
void queryClient.invalidateQueries({ queryKey: ADMIN_ANNOUNCEMENTS_QUERY_KEY});
void queryClient.invalidateQueries({ queryKey: ['announcements']});
}

function fail(error: unknown) {
setNotice({ kind: 'error', text: errorMessage(error)});
}

function closeForm() {
setFormOpen(false);
setEditing(null);
setDraft(EMPTY_DRAFT);
setFormError(null);
setTemplateNotice(null);
}

function openCreate() {
setEditing(null);
setDraft(EMPTY_DRAFT);
setFormError(null);
setTemplateNotice(null);
setFormOpen(true);
}

function openEdit(item: Announcement) {
setEditing(item);
setDraft(draftFrom(item));
setFormError(null);
setTemplateNotice(null);
setFormOpen(true);
}

const createMutation = useMutation({
mutationFn: (input: AnnouncementInput) => adminAnnouncementsApi.create(input),
onSuccess: (data, input) => {
invalidate();
closeForm();
const failure =
input.publishTarget && input.publishTarget!== 'site'
? discordFailure(data?.discord)
: null;
if (failure) {
setNotice({
kind: 'error',
text: `公告已建立，但 Discord 同步失敗：${failure}。可於列表使用「發布至 Discord」重試。`,
});
} else {
setNotice({
kind: 'success',
text:
input.publishTarget === 'discord'
? '公告已發布至 Discord。'
: input.publishTarget === 'both'
? '公告已建立，並已同步發布至 Discord。'
: '公告已建立。',
});
}
},
onError: fail,
});

const updateMutation = useMutation({
mutationFn: ({ id, input}: { id: string | number; input: Partial<AnnouncementInput>}) =>
adminAnnouncementsApi.update(id, input),
onSuccess: () => {
invalidate();
closeForm();
setNotice({ kind: 'success', text: '公告已更新。'});
},
onError: fail,
});

const publishMutation = useMutation({
mutationFn: (id: string | number) => adminAnnouncementsApi.publishDiscord(id),
onSuccess: () => {
invalidate();
setNotice({ kind: 'success', text: '公告已發布至 Discord。'});
},
onError: fail,
});

const deleteMutation = useMutation({
mutationFn: ({ id, scope}: { id: string | number; scope: DeleteScope}) =>
adminAnnouncementsApi.remove(id, scope),
onSuccess: (_data, { id, scope}) => {
invalidate();
setDeletingId(null);
if (editing?.id === id && scope!== 'discord') closeForm();
setNotice({
kind: 'success',
text:
scope === 'discord'
? 'Discord 訊息已刪除，網站公告保留。'
: scope === 'site'
? '網站公告已刪除，Discord 訊息保留。'
: '公告已刪除（網站與 Discord）。',
});
},
onError: fail,
});

const submitting = createMutation.isPending || updateMutation.isPending;

function set<K extends keyof Draft>(key: K, value: Draft[K]) {
setDraft((prev) => ({...prev, [key]: value}));
}


function handleCategoryChange(category: string) {
if (category !== '建交') {
set('category', category);
return;
}
// 選建交自動套模板：內容空白或本來就是模板才替換，手動寫的內容保留不刪。
const parsed = parseDiplomaticTemplate(draft.content);
if (!draft.content.trim() || parsed) {
setTemplateNotice(null);
setDraft((prev) => ({
...prev,
category,
content: diplomaticTemplate(prev.allyCountry, parsed?.date),
title: prev.title.trim() ? prev.title : '建交公告',
}));
} else {
setTemplateNotice('已保留你手動寫的內容，未套用建交模板；要套用請按下方「套用建交模板」。');
set('category', category);
}
}

function handleAllyCountryChange(country: string) {
setDraft((prev) => {
const parsed = parseDiplomaticTemplate(prev.content);
const title =
!prev.title.trim() || prev.title === '建交公告' || /^與.+建交公告$/.test(prev.title)
? country.trim()
? `與${country.trim()}建交公告`
: '建交公告'
: prev.title;
return {
...prev,
allyCountry: country,
title,
// 內容是自動模板（或空白）時即時代入國家名，並沿用模板原本的日期。
content: parsed || !prev.content.trim() ? diplomaticTemplate(country, parsed?.date) : prev.content,
};
});
}

function applyDiplomaticTemplate() {
setDraft((prev) => ({ ...prev, content: diplomaticTemplate(prev.allyCountry) }));
setTemplateNotice(null);
}

function updateAttachment(index: number, patch: Partial<AnnouncementAttachment>) {
setDraft((prev) => ({
...prev,
attachments: prev.attachments.map((a, i) => (i === index? {...a,...patch}: a)),
}));
}

const fileInputRef = useRef<HTMLInputElement>(null);
const [uploading, setUploading] = useState(false);

async function handleUploadFiles(files: FileList | null) {
if (!files || files.length === 0) return;
setUploading(true);
setFormError(null);
try {
const room = MAX_ATTACHMENTS - draft.attachments.filter((a) => a.name.trim() || a.url.trim()).length;
const picked = Array.from(files).slice(0, Math.max(0, room));
if (picked.length === 0) {
setFormError(`附件最多 ${MAX_ATTACHMENTS} 個。`);
return;
}
const rows: AnnouncementAttachment[] = [];
for (const file of picked) {
if (!file.type.startsWith('image/')) {
setFormError(`「${file.name}」不是圖片，已略過。`);
continue;
}
try {
const url = await fileToDataUrl(file);
rows.push({ name: file.name.replace(/\.[^.]+$/, '') + '.jpg', url});
} catch {
setFormError(`「${file.name}」處理失敗或圖片過大，已略過。`);
}
}
if (rows.length > 0) {
setDraft((prev) => ({
...prev,
attachments: [...prev.attachments.filter((a) => a.name.trim() || a.url.trim()), ...rows].slice(0, MAX_ATTACHMENTS),
}));
}
} finally {
setUploading(false);
if (fileInputRef.current) fileInputRef.current.value = '';
}
}

function handleSubmit(event: FormEvent) {
event.preventDefault();
const title = draft.title.trim();
const content = draft.content.trim();
if (!title) return setFormError('請輸入公告標題。');
if (!content) return setFormError('請輸入公告內容。');
if (draft.discordText!== null && !draft.discordText.trim())
return setFormError('Discord 預覽不能是空白；要恢復自動產生請按「重設為自動產生」。');

const attachments: AnnouncementAttachment[] = [];
for (const row of draft.attachments) {
const name = row.name.trim();
const url = row.url.trim();
if (!name &&!url) continue;
if (!name ||!url) return setFormError('附件需同時填寫名稱與連結（或上傳圖片）。');
if (!isDataImage(url)) {
let parsed: URL;
try {
parsed = new URL(url);
} catch {
return setFormError(`附件「${name}」的連結格式不正確。`);
}
if (parsed.protocol!== 'http:' && parsed.protocol!== 'https:') {
return setFormError(`附件「${name}」的連結需以 http:// 或 https:// 開頭。`);
}
}
attachments.push({ name, url});
}

setFormError(null);
const input: AnnouncementInput = {
title,
content,
category: draft.category,
pinned: draft.pinned,
isUrgent: draft.isUrgent,
publisher: draft.publisher.trim(),
publishingUnit: draft.publishingUnit.trim(),
announcingUnit: draft.announcingUnit.trim(),
attachments,
discordText: draft.discordText,
};
if (editing) {
updateMutation.mutate({ id: editing.id, input});
} else {
createMutation.mutate({...input, publishTarget: draft.publishTarget});
}
}

async function copyPreview() {
try {
await navigator.clipboard.writeText(draft.discordText?? discordPreview(draft, editing?.documentNo));
setCopied(true);
window.setTimeout(() => setCopied(false), 2000);
} catch {
setNotice({ kind: 'error', text: '複製失敗，請手動選取預覽文字。'});
}
}

const categoryOptions: string[] = (
ANNOUNCEMENT_CATEGORIES as readonly string[]
).includes(draft.category)
? [...ANNOUNCEMENT_CATEGORIES]
: [...ANNOUNCEMENT_CATEGORIES, draft.category];

const previewAttachments = draft.attachments.filter((a) => a.name.trim() || a.url.trim());

return (
<div className="flex flex-col gap-6">
<div className="flex flex-wrap items-end justify-between gap-3">
<div>
<h2 className="flex items-center gap-2 font-heading text-2xl font-bold tracking-tight">
<Megaphone className="size-5 text-neon" aria-hidden />
公告管理
</h2>
<p className="mt-1 text-sm text-muted">
共 {announcements.items.length} 則公告，可同步發布至 Discord。
</p>
</div>
<div className="flex items-center gap-2">
<Button
variant="ghost"
size="sm"
onClick={() => void announcements.refetch()}
disabled={announcements.isFetching}
>
<RefreshCw
className={cn(announcements.isFetching && 'animate-spin')}
aria-hidden
/>
重新整理
</Button>
<Button size="sm" onClick={openCreate}>
<Plus aria-hidden />
新增公告
</Button>
</div>
</div>

{notice? <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />: null}

{formOpen? (
<Modal title={editing? '編輯公告': '新增公告'} onClose={closeForm} wide>
<div className="grid items-start gap-4 lg:grid-cols-2">
{/* Create / edit form */}
<Card>
<CardHeader>
<CardTitle>{editing? '編輯公告': '新增公告'}</CardTitle>
{editing?.documentNo? (
<p className="font-mono text-xs text-muted">{editing.documentNo}</p>
): null}
</CardHeader>
<CardContent>
<form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
<Field label="標題" htmlFor="ann-title" required>
<input
id="ann-title"
className={inputClass}
value={draft.title}
onChange={(e) => set('title', e.target.value)}
placeholder="公告標題"
disabled={submitting}
/>
</Field>

<div className="grid gap-4 sm:grid-cols-3">
<Field label="分類" htmlFor="ann-category">
<select
id="ann-category"
className={selectClass}
value={draft.category}
onChange={(e) => handleCategoryChange(e.target.value)}
disabled={submitting}
>
{categoryOptions.map((category) => (
<option key={category} value={category}>
{category}
</option>
))}
</select>
</Field>
<Field label="置頂">
<label className="flex h-[42px] cursor-pointer items-center gap-2.5 rounded border border-line bg-bg px-3 text-sm has-[:checked]:border-neon/60 has-[:checked]:text-neon">
<input
type="checkbox"
className="size-4 accent-neon"
checked={draft.pinned}
onChange={(e) => set('pinned', e.target.checked)}
disabled={submitting}
/>
<Pin className="size-4" aria-hidden />
置頂顯示
</label>
</Field>
<Field label="緊急公告">
<button
type="button"
role="switch"
aria-checked={draft.isUrgent}
onClick={() => set('isUrgent', !draft.isUrgent)}
disabled={submitting}
className={cn(
'flex h-[42px] w-full cursor-pointer items-center gap-2.5 rounded border px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
draft.isUrgent
? 'border-red-500/70 bg-red-500/10 text-red-300'
: 'border-line bg-bg text-muted hover:text-ink',
)}
>
<span
className={cn(
'relative h-5 w-9 shrink-0 rounded-full transition-colors',
draft.isUrgent? 'bg-red-500': 'bg-line',
)}
>
<span
className={cn(
'absolute top-0.5 size-4 rounded-full bg-white transition-all',
draft.isUrgent? 'left-[18px]': 'left-0.5',
)}
/>
</span>
<Siren className="size-4" aria-hidden />
{draft.isUrgent? '緊急公告開啟': '緊急公告'}
</button>
</Field>
</div>


{draft.category === '建交' ? (
<Field
label="建交國家"
htmlFor="ann-ally-country"
hint="選建交已自動套用模板（日期為今天），填國家名會即時代入內文與標題，內容仍可自由修改。"
>
<input
id="ann-ally-country"
className={inputClass}
value={draft.allyCountry}
onChange={(e) => handleAllyCountryChange(e.target.value)}
placeholder="某個國家"
disabled={submitting}
/>
</Field>
) : null}
{templateNotice ? (
<div className="flex flex-wrap items-center gap-2">
<p className="text-xs leading-relaxed text-muted">{templateNotice}</p>
<Button variant="outline" size="sm" onClick={applyDiplomaticTemplate} disabled={submitting}>
套用建交模板
</Button>
</div>
) : null}

<Field
label="內容"
htmlFor="ann-content"
required
hint="內容將原樣顯示於網站與 Discord 訊息中，換行會保留。"
>
<textarea
id="ann-content"
className={cn(inputClass, 'min-h-40 resize-y leading-relaxed')}
value={draft.content}
onChange={(e) => set('content', e.target.value)}
placeholder="公告內容…"
disabled={submitting}
/>
</Field>

<div className="grid gap-4 sm:grid-cols-3">
<Field label="發布者" htmlFor="ann-publisher">
<input
id="ann-publisher"
className={inputClass}
value={draft.publisher}
onChange={(e) => set('publisher', e.target.value)}
placeholder="姓名 / 職稱"
disabled={submitting}
/>
</Field>
<Field label="發布單位" htmlFor="ann-publishing-unit">
<input
id="ann-publishing-unit"
className={inputClass}
value={draft.publishingUnit}
onChange={(e) => set('publishingUnit', e.target.value)}
placeholder="發布單位"
disabled={submitting}
/>
</Field>
<Field label="公告單位" htmlFor="ann-announcing-unit">
<input
id="ann-announcing-unit"
className={inputClass}
value={draft.announcingUnit}
onChange={(e) => set('announcingUnit', e.target.value)}
placeholder="公告單位"
disabled={submitting}
/>
</Field>
</div>

<Field
label="附件"
hint={`最多 ${MAX_ATTACHMENTS} 個附件：可貼連結，或上傳圖片（自動縮放壓縮）。`}
>
<div className="flex flex-col gap-2">
{draft.attachments.map((attachment, index) => (
<div
key={index}
className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1.4fr_auto]"
>
<input
className={inputClass}
value={attachment.name}
onChange={(e) => updateAttachment(index, { name: e.target.value})}
placeholder="附件名稱"
aria-label={`附件 ${index + 1} 名稱`}
disabled={submitting}
/>
{isDataImage(attachment.url)? (
<div className="col-span-2 flex items-center gap-3 sm:col-span-1">
<img
src={attachment.url}
alt={attachment.name || `附件 ${index + 1}`}
className="h-12 w-16 shrink-0 rounded border border-line object-cover"
/>
<span className="text-xs text-muted">已上傳圖片（{Math.round(attachment.url.length / 1024)} KB）</span>
</div>
): (
<input
className={cn(inputClass, 'col-span-2 sm:col-span-1')}
value={attachment.url}
onChange={(e) => updateAttachment(index, { url: e.target.value})}
placeholder="https://…"
aria-label={`附件 ${index + 1} 連結`}
inputMode="url"
disabled={submitting}
/>
)}
<Button
variant="ghost"
size="icon"
className="row-start-1 sm:row-start-auto"
aria-label={`移除附件 ${index + 1}`}
onClick={() =>
set(
'attachments',
draft.attachments.filter((_, i) => i!== index),
)
}
disabled={submitting}
>
<X aria-hidden />
</Button>
</div>
))}
<div className="flex flex-wrap gap-2">
<Button
variant="outline"
size="sm"
onClick={() =>
set('attachments', [...draft.attachments, { name: '', url: ''}])
}
disabled={submitting || draft.attachments.length >= MAX_ATTACHMENTS}
>
<Paperclip aria-hidden />
新增連結附件（{draft.attachments.length}/{MAX_ATTACHMENTS}）
</Button>
<Button
variant="outline"
size="sm"
onClick={() => fileInputRef.current?.click()}
disabled={submitting || uploading || draft.attachments.length >= MAX_ATTACHMENTS}
>
{uploading? <Loader2 className="animate-spin" aria-hidden />: <ImagePlus aria-hidden />}
上傳圖片
</Button>
<input
ref={fileInputRef}
type="file"
accept="image/*"
multiple
className="hidden"
aria-label="上傳附件圖片"
onChange={(e) => void handleUploadFiles(e.target.files)}
/>
</div>
</div>
</Field>

{editing? (
<p className="text-xs leading-relaxed text-muted">
編輯後如需更新 Discord 訊息，請在下方列表使用「重新發布至 Discord」。
</p>
): (
<Field label="發布目標" htmlFor="ann-publish-target">
<select
id="ann-publish-target"
className={selectClass}
value={draft.publishTarget}
onChange={(e) => set('publishTarget', e.target.value as PublishTarget)}
disabled={submitting}
>
{(Object.keys(PUBLISH_TARGET_LABELS) as PublishTarget[]).map(
(target) => (
<option key={target} value={target}>
{PUBLISH_TARGET_LABELS[target]}
</option>
),
)}
</select>
</Field>
)}

{formError? <ErrorNote message={formError} />: null}

<div className="flex flex-wrap gap-2">
<Button type="submit" disabled={submitting}>
{submitting? (
<Loader2 className="animate-spin" aria-hidden />
): editing? (
<Check aria-hidden />
): (
<Send aria-hidden />
)}
{editing? '儲存變更': '發布公告'}
</Button>
<Button variant="outline" onClick={closeForm} disabled={submitting}>
取消
</Button>
</div>
</form>
</CardContent>
</Card>

{/* Discord preview */}
<Card>
<CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
<CardTitle className="flex items-center gap-2 text-base">
<MessageCircle className="size-4 text-neon" aria-hidden />
Discord 預覽
</CardTitle>
<Button variant="ghost" size="sm" onClick={() => void copyPreview()}>
{copied? <Check aria-hidden />: <Copy aria-hidden />}
{copied? '已複製': '複製文字'}
</Button>
</CardHeader>
<CardContent className="flex flex-col gap-3">
<textarea
aria-label="Discord 預覽（可直接編輯）"
className="min-h-72 w-full resize-y whitespace-pre-wrap break-words rounded border border-line bg-[#1e1f22] px-4 py-3 font-sans text-sm leading-relaxed text-[#dbdee1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/70"
value={draft.discordText?? discordPreview(draft, editing?.documentNo)}
onChange={(e) => set('discordText', e.target.value)}
disabled={submitting}
maxLength={2000}
/>
{draft.discordText!== null? (
<div className="flex flex-wrap items-center gap-2">
<Badge variant="secondary">已手動編輯預覽</Badge>
<p className="text-xs text-muted">
發布到 Discord 的就是上面這段文字；左邊欄位再改不會自動同步到這裡。
</p>
<Button
variant="outline"
size="sm"
onClick={() => set('discordText', null)}
disabled={submitting}
>
<RefreshCw aria-hidden />
重設為自動產生
</Button>
</div>
): (
<p className="text-xs text-muted">
預覽可直接點進去改，改完發布到 Discord 的就是改過的版本。
</p>
)}
{!editing? (
<p className="text-xs text-muted">文號（虛外字第 YYYYMMDD-N 號）將於發布後自動產生，手動編輯時保留這行即可，發布時會自動換成正式文號。</p>
): null}
{previewAttachments.length > 0? (
<div className="flex flex-col gap-1.5">
<p className="text-xs font-medium text-muted">附件</p>
<ul className="flex flex-col gap-1">
{previewAttachments.map((attachment, index) => (
<li
key={index}
className="flex items-center gap-2 text-sm text-muted"
>
<Paperclip className="size-3.5 shrink-0 text-neon" aria-hidden />
<span className="truncate">
{attachment.name.trim() || '（未命名附件）'}
</span>
{isDataImage(attachment.url)? (
<img src={attachment.url} alt="" className="h-8 w-12 shrink-0 rounded border border-line object-cover" />
): attachment.url.trim()? (
<span className="truncate font-mono text-xs">
{attachment.url.trim()}
</span>
): null}
</li>
))}
</ul>
</div>
): null}
</CardContent>
</Card>
</div>
</Modal>
): null}

{/* List */}
{announcements.isPending? (
<LoadingState label="載入公告中…" />
): announcements.isError? (
<Card className="flex flex-col items-start gap-3 px-6 py-8">
<ErrorNote message={errorMessage(announcements.error)} />
<Button variant="outline" size="sm" onClick={() => void announcements.refetch()}>
<RefreshCw aria-hidden />
重試
</Button>
</Card>
): announcements.items.length === 0? (
<EmptyState title="尚無公告" description="點「新增公告」發布第一則公告。" />
): (
<ul className="flex flex-col gap-3">
{announcements.items.map((item) => {
const date = formatDate(item.publishedAt?? item.createdAt);
const body = item.content?? item.body;
const meta = [item.publisher, item.publishingUnit, item.announcingUnit, date]
.filter(Boolean)
.join(' · ');
const publishing =
publishMutation.isPending && publishMutation.variables === item.id;
const deleting =
deleteMutation.isPending && deleteMutation.variables?.id === item.id;
const hasDiscordMessage = Boolean(item.discordSynced || item.discordMessageId);
const deleteBlocked = deleteScope === 'discord' &&!hasDiscordMessage;

return (
<li key={item.id}>
<Card className="transition-colors hover:border-neon/40">
<CardContent className="flex flex-col gap-3 py-5">
<div className="flex flex-wrap items-center gap-2">
{item.category? <Badge>{item.category}</Badge>: null}
{item.pinned? (
<Badge variant="outline">
<Pin className="size-3" aria-hidden />
置頂
</Badge>
): null}
{item.isUrgent? (
<Badge className="border-red-500/60 bg-red-500/10 text-red-300">
<Siren className="size-3" aria-hidden />
緊急
</Badge>
): null}
{item.discordSynced? (
<Badge>
<MessageCircle className="size-3" aria-hidden />
已同步 Discord
</Badge>
): (
<Badge variant="secondary">未同步 Discord</Badge>
)}
{item.edited? <Badge variant="secondary">已編輯</Badge>: null}
{item.documentNo? (
<span className="font-mono text-[11px] text-muted">
{item.documentNo}
</span>
): null}
{date? (
<span className="ml-auto font-mono text-[11px] text-muted">
{date}
</span>
): null}
</div>

<div>
<h3 className="font-heading text-lg font-semibold leading-snug">
{item.title}
</h3>
{meta? (
<p className="mt-1 font-mono text-xs text-muted">{meta}</p>
): null}
{body? (
<p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">
{body}
</p>
): null}
{item.attachments && item.attachments.length > 0? (
<ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
{item.attachments.map((attachment, index) => (
<li key={index}>
<a
href={attachment.url}
target="_blank"
rel="noreferrer"
className="inline-flex items-center gap-1.5 text-sm text-neon hover:underline"
>
<Paperclip className="size-3.5" aria-hidden />
{attachment.name}
</a>
</li>
))}
</ul>
): null}
</div>

<div className="flex flex-wrap gap-2 border-t border-line pt-3">
<Button variant="outline" size="sm" onClick={() => openEdit(item)}>
<Pencil aria-hidden />
編輯
</Button>
<Button
variant="outline"
size="sm"
onClick={() => publishMutation.mutate(item.id)}
disabled={publishing}
>
{publishing? (
<Loader2 className="animate-spin" aria-hidden />
): (
<Send aria-hidden />
)}
{item.discordSynced? '重新發布至 Discord': '發布至 Discord'}
</Button>
<Button
variant="outline"
size="sm"
className="ml-auto border-red-500/40 text-red-300 hover:border-red-400 hover:text-red-200"
onClick={() => {
setDeletingId(deletingId === item.id? null: item.id);
setDeleteScope(hasDiscordMessage? 'both': 'site');
}}
aria-expanded={deletingId === item.id}
>
<Trash2 aria-hidden />
刪除
</Button>
</div>

{deletingId === item.id? (
<div className="flex flex-col gap-3 rounded border border-red-500/40 bg-red-500/5 px-4 py-3">
<p className="text-sm leading-relaxed">
確定要刪除「{item.title}」嗎？此操作無法復原。
</p>
<div className="flex flex-col gap-2 sm:flex-row sm:items-end">
<Field
label="刪除範圍"
htmlFor={`delete-scope-${item.id}`}
hint={
deleteBlocked
? '此公告尚未同步至 Discord，沒有可刪除的 Discord 訊息。'
: DELETE_SCOPE_HINTS[deleteScope]
}
className="flex-1"
>
<select
id={`delete-scope-${item.id}`}
className={selectClass}
value={deleteScope}
onChange={(e) => setDeleteScope(e.target.value as DeleteScope)}
disabled={deleting}
>
{(Object.keys(DELETE_SCOPE_LABELS) as DeleteScope[]).map(
(scope) => (
<option key={scope} value={scope}>
{DELETE_SCOPE_LABELS[scope]}
</option>
),
)}
</select>
</Field>
<div className="flex gap-2">
<Button
size="sm"
className="bg-red-500 text-white shadow-none hover:bg-red-400"
onClick={() =>
deleteMutation.mutate({ id: item.id, scope: deleteScope})
}
disabled={deleting || deleteBlocked}
>
{deleting? (
<Loader2 className="animate-spin" aria-hidden />
): (
<Trash2 aria-hidden />
)}
確認刪除
</Button>
<Button
variant="outline"
size="sm"
onClick={() => setDeletingId(null)}
disabled={deleting}
>
取消
</Button>
</div>
</div>
</div>
): null}
</CardContent>
</Card>
</li>
);
})}
</ul>
)}
</div>
);
}
