#!/usr/bin/env bash
set -euo pipefail

# Restore a Supabase backup produced by .github/workflows/backup-supabase.yml
# (scripts/backup-supabase.ts under the hood — see that file for why this is
# a logical, table-by-table backup over the REST API rather than a pg_dump).
#
# Deliberately a script you run yourself, by hand — never a CI job.
# Restoring writes data into whatever database NEXT_PUBLIC_SUPABASE_URL /
# SUPABASE_SERVICE_ROLE_KEY currently point at, and needs a human decision
# every single time, not a button anyone (or anything) can press unattended.
#
# It is an UPSERT, not a wipe-and-replace — see restore-supabase-backup.ts's
# own header for exactly what that does and doesn't do.
#
# Usage:
#   scripts/restore-supabase-backup.sh [backup-filename]
#
#   backup-filename  One file from the `backups` branch, e.g.
#                     ironlog-20261221-031700.json.enc. Omit it to use the
#                     most recent backup on that branch.
#
# Requires:
#   - BACKUP_ENCRYPTION_PASSPHRASE in your environment (source
#     .env.backup.local, or pull it from your password manager if that
#     file is gone — GitHub Secrets cannot be read back).
#   - NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your
#     environment, pointed at wherever you actually want to restore into —
#     your live database (source .env), or a scratch project if you're
#     testing the restore path itself first, which is usually the safer
#     first move.
#   - git, with `origin` pointing at this repo.
#   - npx tsx (auto-installed on first use, same as every other *.ts script
#     in scripts/).

BACKUP_FILE="${1:-}"

if [ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]; then
  echo "BACKUP_ENCRYPTION_PASSPHRASE is not set." >&2
  echo "Run: set -a; source .env.backup.local; set +a    (if that file still exists)" >&2
  exit 1
fi

if [ -z "${NEXT_PUBLIC_SUPABASE_URL:-}" ] || [ -z "${SUPABASE_SERVICE_ROLE_KEY:-}" ]; then
  echo "NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY are not set." >&2
  echo "Run: set -a; source .env.local; source .env; set +a    (to target your live database)" >&2
  exit 1
fi

git fetch origin backups --quiet

if [ -z "$BACKUP_FILE" ]; then
  BACKUP_FILE="$(git ls-tree -r --name-only origin/backups -- backups | xargs -n1 basename | sort | tail -n1)"
  if [ -z "$BACKUP_FILE" ]; then
    echo "No backups found on the backups branch." >&2
    exit 1
  fi
  echo "No backup filename given — using the most recent: $BACKUP_FILE"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

ENC_PATH="$TMP_DIR/backup.json.enc"
JSON_PATH="$TMP_DIR/backup.json"

echo "Reading backups/$BACKUP_FILE from origin/backups..."
git show "origin/backups:backups/$BACKUP_FILE" > "$ENC_PATH"

echo "Decrypting..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE \
  -in "$ENC_PATH" -out "$JSON_PATH"

# A visible, specific target — not just "yes" — so this can't be confirmed
# on autopilot.
TARGET_HOST="$(echo "$NEXT_PUBLIC_SUPABASE_URL" | sed -E 's#^https?://##; s#/.*##')"
echo ""
echo "!! This will UPSERT every row from backups/$BACKUP_FILE into:"
echo "!!   $TARGET_HOST"
echo "!! It does not delete anything already there — see restore-supabase-backup.ts"
echo "!! if you need an exact rollback instead of a restore-on-top."
echo ""
read -r -p "Type the host name above exactly to continue: " CONFIRM
if [ "$CONFIRM" != "$TARGET_HOST" ]; then
  echo "Host name didn't match — aborting. Nothing was restored."
  exit 1
fi

echo "Restoring..."
npx tsx scripts/restore-supabase-backup.ts "$JSON_PATH"

echo "Done. Run scripts/verify-history.ts to confirm what landed."
