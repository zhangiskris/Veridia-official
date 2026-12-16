import { PrismaClient } from '@prisma/client';

export const isDatabaseConfigured = Boolean(process.env.DATABASE_URL?.trim());

let client: PrismaClient | null = null;

/**
 * Returns the shared PrismaClient, or null when DATABASE_URL is not set.
 * The client is created lazily so the server can boot (and serve /healthz
 * and the default site config) without a database.
 */
export function getPrisma(): PrismaClient | null {
  if (!isDatabaseConfigured) {
    return null;
  }
  if (!client) {
    client = new PrismaClient();
  }
  return client;
}
