#!/usr/bin/env bash
set -euo pipefail

# Restore a Supabase backup produced by .github/workflows/backup-supabase.yml.
#
# Deliberately a script you run yourself, by hand — never a CI job.
# Restoring is destructive to whatever's in the target database right now
# and needs a human decision every single time, not a button anyone (or
# anything) can press unattended.
#
# Usage:
#   scripts/restore-supabase-backup.sh [backup-filename] [target-db-url]
#
#   backup-filename  One file from the `backups` branch, e.g.
#                     ironlog-20261221-031700.dump.enc. Omit it to use the
#                     most recent backup on that branch.
#   target-db-url     Defaults to DIRECT_URL from .env (your live database —
#                     double-check that's really what you want). Pass a
#                     different connection string to restore into a scratch
#                     database instead, which is usually the safer first move.
#
# Requires:
#   - BACKUP_ENCRYPTION_PASSPHRASE in your environment (source
#     .env.backup.local, or pull it from your password manager if that
#     file is gone — GitHub Secrets cannot be read back).
#   - pg_restore on your PATH (postgresql-client; `brew install postgresql@16`).
#   - git, with `origin` pointing at this repo.

BACKUP_FILE="${1:-}"
TARGET_DB_URL="${2:-}"

if [ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]; then
  echo "BACKUP_ENCRYPTION_PASSPHRASE is not set." >&2
  echo "Run: set -a; source .env.backup.local; set +a    (if that file still exists)" >&2
  exit 1
fi

if [ -z "$TARGET_DB_URL" ]; then
  if [ ! -f .env ]; then
    echo "No target DB URL given and no .env to default DIRECT_URL from." >&2
    exit 1
  fi
  TARGET_DB_URL="$(grep '^DIRECT_URL=' .env | cut -d= -f2-)"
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

ENC_PATH="$TMP_DIR/backup.dump.enc"
DUMP_PATH="$TMP_DIR/backup.dump"

echo "Reading backups/$BACKUP_FILE from origin/backups..."
git show "origin/backups:backups/$BACKUP_FILE" > "$ENC_PATH"

echo "Decrypting..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE \
  -in "$ENC_PATH" -out "$DUMP_PATH"

# A visible, specific target host — not just "yes" — so this can't be
# confirmed on autopilot. host-only, never the password.
TARGET_HOST="$(echo "$TARGET_DB_URL" | sed -E 's#.*@([^:/]+).*#\1#')"
echo ""
echo "!! This will DROP AND RECREATE tables in:"
echo "!!   $TARGET_HOST"
echo "!! using backups/$BACKUP_FILE"
echo "!! Anything in that database that isn't in this backup is gone after this."
echo ""
read -r -p "Type the host name above exactly to continue: " CONFIRM
if [ "$CONFIRM" != "$TARGET_HOST" ]; then
  echo "Host name didn't match — aborting. Nothing was restored."
  exit 1
fi

echo "Restoring..."
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname="$TARGET_DB_URL" "$DUMP_PATH"

echo "Done. Run scripts/verify-history.ts against this database to confirm what landed."
