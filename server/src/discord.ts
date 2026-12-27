const DISCORD_API = 'https://discord.com/api/v10';

export function botToken(): string | null {
  return process.env.DISCORD_BOT_TOKEN?.trim() || null;
}

export function webhookUrl(): string | null {
  const url =
    process.env.DISCORD_WEBHOOK_URL?.trim() ||
    process.env.DISCORD_CHANNEL_URL?.trim() ||
    null;
  // Only accept real Discord webhook URLs, so a channel link pasted under
  // the alias name can never be POSTed to by mistake.
  return url && /^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\//.test(url)
    ? url
    : null;
}

export interface AnnouncementLike {
  documentNo: string;
  content: string;
  isUrgent?: boolean;
  publisher: string;
  publishingUnit: string;
  announcingUnit: string;
  attachments: unknown;
  discordText?: string | null;
}

export interface Attachment {
  name: string;
  url: string;
}

export function parseAttachments(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (a): a is Attachment =>
        typeof a === 'object' && a !== null &&
        typeof (a as Attachment).name === 'string' &&
        typeof (a as Attachment).url === 'string',
    )
    .slice(0, 5);
}

const ANNOUNCEMENT_DIVIDER = '= '.repeat(19) + '=';

/** Exact Discord announcement format; content truncated to fit 2000 chars. */
export function formatAnnouncement(a: AnnouncementLike): string {
  // DB 文號為「虛外字第 YYYYMMDD-NN號」，Discord 訊息中號前加空格。
  const documentNo = a.documentNo.replace(/\s*號$/, ' 號');
  // Manually edited preview wins verbatim; only the document-number
  // placeholder (present when edited before first publish) is filled in.
  if (a.discordText?.trim()) {
    return a.discordText
      .replace(/虛外字第\s*YYYYMMDD-NN\s*號/, documentNo)
      .slice(0, 2000);
  }
  const title = a.isUrgent ? '【VDR國家重要公告】' : '【VDR國家發展公告】';
  const header = `# __**${title}**__\n\n條約編號：${documentNo}\n${ANNOUNCEMENT_DIVIDER}\n\n`;
  const footer = `\n\n${ANNOUNCEMENT_DIVIDER}\n\n發布者：${a.publisher}\n發布單位：${a.publishingUnit}\n公告單位：${a.announcingUnit}`;
  const limit = 2000 - header.length - footer.length;
  let content = a.content;
  if (content.length > limit) {
    const note = '\n…（內容過長，截斷顯示，全文見官網）';
    content = content.slice(0, Math.max(0, limit - note.length)) + note;
  }
  return header + content + footer;
}

async function buildForm(content: string, attachments: Attachment[]): Promise<FormData> {
  const form = new FormData();
  form.append('payload_json', JSON.stringify({ content, allowed_mentions: { parse: [] } }));
  let i = 0;
  for (const att of attachments.slice(0, 5)) {
    try {
      let buf: Buffer;
      let type: string;
      const dataMatch = att.url.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (dataMatch) {
        type = dataMatch[1];
        buf = Buffer.from(dataMatch[2], 'base64');
      } else {
        const res = await fetch(att.url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) continue;
        buf = Buffer.from(await res.arrayBuffer());
        type = res.headers.get('content-type') ?? 'application/octet-stream';
      }
      if (buf.length > 10 * 1024 * 1024) continue;
      form.append(`files[${i}]`, new Blob([buf], { type }), att.name || `attachment-${i}`);
      i += 1;
    } catch {
      // Attachment fetch failure should not block the announcement text.
    }
  }
  return form;
}

export interface PublishResult {
  via: 'bot' | 'webhook';
  messageId: string;
  channelId: string | null;
}

export class DiscordError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function postMessage(url: string, headers: Record<string, string>, form: FormData) {
  const res = await fetch(url, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = JSON.parse(text) as Record<string, unknown>; } catch { /* non-json */ }
  return { res, json, text };
}

export async function publishAnnouncement(
  a: AnnouncementLike,
  channelId: string | null,
): Promise<PublishResult> {
  const content = formatAnnouncement(a);
  const attachments = parseAttachments(a.attachments);
  const token = botToken();
  const webhook = webhookUrl();

  if (token && channelId) {
    const form = await buildForm(content, attachments);
    const { res, json, text } = await postMessage(
      `${DISCORD_API}/channels/${channelId}/messages`,
      { Authorization: `Bot ${token}` },
      form,
    );
    if (res.ok && typeof json.id === 'string') {
      return { via: 'bot', messageId: json.id, channelId };
    }
    if (res.status !== 403 && res.status !== 404) {
      throw new DiscordError(res.status, `discord bot publish failed (${res.status}): ${text.slice(0, 200)}`);
    }
    if (!webhook) {
      throw new DiscordError(res.status, `discord bot publish failed (${res.status}) and no webhook configured`);
    }
    // fall through to webhook fallback
  }

  if (webhook) {
    const form = await buildForm(content, attachments);
    const sep = webhook.includes('?') ? '&' : '?';
    const { res, json, text } = await postMessage(`${webhook}${sep}wait=true`, {}, form);
    if (res.ok && typeof json.id === 'string') {
      return {
        via: 'webhook',
        messageId: json.id,
        channelId: typeof json.channel_id === 'string' ? json.channel_id : channelId,
      };
    }
    throw new DiscordError(res.status, `discord webhook publish failed (${res.status}): ${text.slice(0, 200)}`);
  }

  throw new DiscordError(503, 'discord not configured (set DISCORD_BOT_TOKEN + DISCORD_CHANNEL_ID or DISCORD_WEBHOOK_URL)');
}

export async function deleteAnnouncementMessage(opts: {
  messageId: string;
  channelId: string | null;
  via: string | null;
}): Promise<'bot' | 'webhook'> {
  const token = botToken();
  const webhook = webhookUrl();
  const errors: string[] = [];

  const tryBot = async (): Promise<boolean> => {
    if (!token || !opts.channelId) return false;
    const res = await fetch(`${DISCORD_API}/channels/${opts.channelId}/messages/${opts.messageId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok || res.status === 404) return true;
    errors.push(`bot delete ${res.status}`);
    return false;
  };

  const tryWebhook = async (): Promise<boolean> => {
    if (!webhook) return false;
    const match = webhook.match(/\/webhooks\/(\d+)\/([^/?]+)/);
    if (!match) { errors.push('webhook url unparsable'); return false; }
    const res = await fetch(`${DISCORD_API}/webhooks/${match[1]}/${match[2]}/messages/${opts.messageId}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok || res.status === 404) return true;
    errors.push(`webhook delete ${res.status}`);
    return false;
  };

  if (opts.via === 'webhook') {
    if (await tryWebhook()) return 'webhook';
    if (await tryBot()) return 'bot';
  } else {
    if (await tryBot()) return 'bot';
    if (await tryWebhook()) return 'webhook';
  }
  throw new DiscordError(502, `discord delete failed: ${errors.join('; ') || 'discord not configured'}`);
}

export async function sendBotDm(discordId: string, content: string): Promise<void> {
  const token = botToken();
  if (!token) throw new DiscordError(503, 'discord bot not configured');
  const headers = { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' };
  const channelRes = await fetch(`${DISCORD_API}/users/@me/channels`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ recipient_id: discordId }),
    signal: AbortSignal.timeout(15000),
  });
  if (!channelRes.ok) throw new DiscordError(channelRes.status, 'failed to open DM channel');
  const channel = (await channelRes.json()) as { id: string };
  const msgRes = await fetch(`${DISCORD_API}/channels/${channel.id}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ content }),
    signal: AbortSignal.timeout(15000),
  });
  if (!msgRes.ok) throw new DiscordError(msgRes.status, 'failed to send DM');
}

export async function fetchDiscordUserByBot(
  discordId: string,
): Promise<{ username: string; avatar: string | null } | null> {
  const token = botToken();
  if (!token) return null;
  try {
    const res = await fetch(`${DISCORD_API}/users/${discordId}`, {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { username?: string; avatar?: string | null };
    return { username: user.username ?? discordId, avatar: user.avatar ?? null };
  } catch {
    return null;
  }
}
