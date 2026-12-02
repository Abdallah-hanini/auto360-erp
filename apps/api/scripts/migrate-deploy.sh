#!/bin/sh
# Applies database migrations during the Vercel build (prisma migrate deploy needs a direct,
# non-pooled connection). Takes the postgres URL out of DIRECT_URL, or else out of the pooled
# Neon DATABASE_URL with "-pooler" and pooler-only parameters removed. Tolerates a value pasted
# in quotes or as Neon's "psql '…'" command. Never prints either URL.
# Only production builds migrate: a preview build of an unmerged branch must not change the
# database. Without VERCEL_ENV the build fails rather than silently leaving migrations out.
set -eu
case "${VERCEL_ENV:-}" in
  production) ;;
  preview | development)
    echo "Skipping database migrations: only production builds migrate (VERCEL_ENV=$VERCEL_ENV)"
    exit 0
    ;;
  *)
    echo "VERCEL_ENV is not production, preview or development; cannot tell whether to migrate." >&2
    echo "On Vercel, turn on 'Automatically expose System Environment Variables'." >&2
    exit 1
    ;;
esac
pick() { printf '%s' "$1" | grep -oE "postgres(ql)?://[^[:space:]'\"]+" | head -n 1 || true; }
url=$(pick "${DIRECT_URL:-}")
if [ -z "$url" ]; then
  pooled=$(pick "${DATABASE_URL:-}")
  if [ -z "$pooled" ]; then
    echo "Neither DIRECT_URL nor DATABASE_URL contains a postgresql:// address" >&2
    exit 1
  fi
  url=$(printf '%s' "$pooled" | sed -e 's/-pooler\././' -e 's/[?&]pgbouncer=true//' -e 's/[?&]connection_limit=[0-9]*//')
  echo "Using the direct form of DATABASE_URL for migrations"
fi
url=$(printf '%s' "$url" | sed -e 's/[?&]channel_binding=[^&]*//')
case "$url" in *\?*) ;; *) url=$(printf '%s' "$url" | sed 's/&/?/') ;; esac
DATABASE_URL="$url" exec pnpm exec prisma migrate deploy
