/**
 * The postgres connection string inside a pasted value: accepts the plain URL, the URL in quotes,
 * or Neon's "psql 'postgresql://…'" command. Neon's channel_binding parameter is dropped (the
 * Prisma engine does not support it). Returns undefined when no postgres URL is present.
 */
export function extractDatabaseUrl(raw: string | undefined): string | undefined {
  const m = /postgres(?:ql)?:\/\/[^\s'"]+/.exec(raw ?? '');
  if (!m) return undefined;
  return m[0].replace(/([?&])channel_binding=[^&]*&?/, '$1').replace(/[?&]$/, '');
}

/** Rewrites DATABASE_URL in place (Prisma reads it from process.env), when it can be recovered. */
export function normalizeDatabaseUrl(env: Record<string, string | undefined> = process.env): void {
  const url = extractDatabaseUrl(env.DATABASE_URL);
  if (url) env.DATABASE_URL = url;
}
