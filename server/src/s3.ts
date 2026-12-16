import crypto from 'crypto';

/**
 * Minimal S3-compatible presigned URL signer (AWS Signature V4, query-string
 * auth, path-style addressing). Works with Cloudflare R2, Neon object storage
 * and other S3-compatible private buckets without extra dependencies.
 *
 * Required env: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
 * Optional env: S3_REGION (default "auto", which R2 expects).
 * When any required var is missing, uploads are reported as not configured
 * and callers degrade gracefully (503) instead of failing obscurely.
 */

export interface S3Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

export function s3Config(): S3Config | null {
  const endpoint = process.env.S3_ENDPOINT?.trim().replace(/\/$/, '');
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint,
    bucket,
    accessKeyId,
    secretAccessKey,
    region: process.env.S3_REGION?.trim() || 'auto',
  };
}

export const uploadsConfigured = (): boolean => s3Config() !== null;

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/** RFC 3986 encoding as required by SigV4 (unreserved chars stay literal). */
function uriEncode(value: string, encodeSlash = true): string {
  return value
    .split('')
    .map((ch) => {
      if (/[A-Za-z0-9\-._~]/.test(ch)) return ch;
      if (ch === '/' && !encodeSlash) return ch;
      return [...Buffer.from(ch, 'utf8')]
        .map((b) => `%${b.toString(16).toUpperCase().padStart(2, '0')}`)
        .join('');
    })
    .join('');
}

export interface PresignOptions {
  method: 'PUT' | 'GET';
  key: string;
  expiresInSeconds?: number;
  contentType?: string;
  downloadName?: string;
}

/** Returns a presigned URL valid for `expiresInSeconds` (default 300). */
export function presignUrl(config: S3Config, options: PresignOptions): string {
  const expires = options.expiresInSeconds ?? 300;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;

  const url = new URL(config.endpoint);
  const canonicalUri = `/${uriEncode(config.bucket)}/${uriEncode(options.key, false)}`;

  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  };
  if (options.method === 'GET' && options.downloadName) {
    query['response-content-disposition'] =
      `attachment; filename*=UTF-8''${uriEncode(options.downloadName)}`;
  }
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`)
    .join('&');

  const canonicalRequest = [
    options.method,
    canonicalUri,
    canonicalQuery,
    `host:${url.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, config.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign)
    .digest('hex');

  return `${config.endpoint}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
