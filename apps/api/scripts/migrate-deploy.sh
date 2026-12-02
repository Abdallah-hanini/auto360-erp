#!/bin/sh
# Applies database migrations during the Vercel build (prisma migrate deploy needs a direct,
# non-pooled connection). Uses DIRECT_URL when it is a postgres URL; otherwise derives it from the
# pooled Neon DATABASE_URL (drop "-pooler" from the host and the pooler-only parameters).
# Never prints either URL.
set -eu
case "${DIRECT_URL:-}" in
  postgres://*|postgresql://*) url="$DIRECT_URL" ;;
  *)
    case "${DATABASE_URL:-}" in
      postgres://*|postgresql://*) ;;
      *) echo "DATABASE_URL is missing or is not a postgresql:// URL" >&2; exit 1 ;;
    esac
    url=$(printf '%s' "$DATABASE_URL" | sed -e 's/-pooler\././' -e 's/[?&]pgbouncer=true//' -e 's/[?&]connection_limit=[0-9]*//' -e 's/[?&]channel_binding=require//')
    case "$url" in *\?*) ;; *) url=$(printf '%s' "$url" | sed 's/&/?/') ;; esac
    echo "DIRECT_URL not set to a postgres URL: using the direct form of DATABASE_URL"
    ;;
esac
DATABASE_URL="$url" exec pnpm exec prisma migrate deploy
