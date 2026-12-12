#!/bin/bash
set -euo pipefail
umask 077

label=dev.howardism.private-backup
state="$HOME/Library/Application Support/howardism-private-backup"
queue="$state/queue"
request="$queue/published"
tag=howardism-private-backup
staging_tag="$tag-staging"

fail() {
  printf 'Private backup: %s\n' "$*" >&2
  exit 1
}

after_publish() {
  [[ "$(uname -s)" == Darwin ]] || return 0
  local domain
  domain="gui/$(id -u)"
  if launchctl print "$domain/$label" >/dev/null 2>&1; then
    if ! touch "$request"; then
      printf 'Warning: could not queue private backup at %s\n' "$request" >&2
    fi
  fi
}

xml() {
  printf '%s' "$1" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g'
}

launch_agent() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$(xml "$script_dir/private-backup.sh")</string>
    <string>run</string>
    <string>$(xml "$config")</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>3</integer>
    <key>Minute</key>
    <integer>0</integer>
  </dict>
  <key>QueueDirectories</key>
  <array>
    <string>$(xml "$queue")</string>
  </array>
  <key>StandardOutPath</key>
  <string>$(xml "$state/backup.log")</string>
  <key>StandardErrorPath</key>
  <string>$(xml "$state/backup.log")</string>
</dict>
</plist>
EOF
}

read_config() {
  VAULT_ROOT='' LEDGER_PATH='' CLI_STATE_ROOT='' BUN_BIN='' RESTIC_BIN=''
  R2_ACCOUNT_ID='' R2_BACKUP_BUCKET='' BACKUP_HOST=''
  local key value
  while IFS='=' read -r key value || [[ -n "$key" ]]; do
    case "$key" in
      '' | \#*) ;;
      VAULT_ROOT | LEDGER_PATH | CLI_STATE_ROOT | BUN_BIN | RESTIC_BIN | \
        R2_ACCOUNT_ID | R2_BACKUP_BUCKET | BACKUP_HOST)
        printf -v "$key" '%s' "$value"
        ;;
      *) fail "Unknown config setting: $key" ;;
    esac
  done < "$config"

  [[ "$R2_ACCOUNT_ID" =~ ^[0-9a-f]{32}$ ]] || fail "Set R2_ACCOUNT_ID to the R2 account ID"
  [[ "$R2_BACKUP_BUCKET" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] ||
    fail "Set R2_BACKUP_BUCKET to the dedicated backup bucket"
  case "$R2_BACKUP_BUCKET" in
    howardism-content-prod | howardism-content-fixtures)
      fail "The publication buckets cannot be used for backups"
      ;;
  esac
  [[ "$RESTIC_BIN" = /* && -f "$RESTIC_BIN" && -x "$RESTIC_BIN" ]] ||
    fail "Set RESTIC_BIN to the absolute path to restic"
}

keychain() {
  local secret
  secret=$(security find-generic-password -w -s "$label" -a "$1" \
    "$HOME/Library/Keychains/login.keychain-db") ||
    fail "Could not read the $1 item from the login Keychain"
  [[ -n "$secret" ]] || fail "The $1 Keychain item is empty"
  printf '%s' "$secret"
}

run_restic() (
  set +x
  unset AWS_SESSION_TOKEN AWS_SECURITY_TOKEN \
    RESTIC_PASSWORD_FILE RESTIC_PASSWORD_COMMAND RESTIC_REPOSITORY_FILE
  AWS_ACCESS_KEY_ID=$(keychain r2-access-key-id) || exit 1
  AWS_SECRET_ACCESS_KEY=$(keychain r2-secret-access-key) || exit 1
  RESTIC_PASSWORD=$(keychain restic-password) || exit 1
  export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY RESTIC_PASSWORD
  exec "$RESTIC_BIN" \
    -r "s3:https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com/$R2_BACKUP_BUCKET" \
    -o s3.region=auto -o s3.bucket-lookup=path "$@"
)

backup() {
  [[ "$BACKUP_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]] ||
    fail "Set BACKUP_HOST to a stable name for this backup set"
  [[ "$BUN_BIN" = /* && -f "$BUN_BIN" && -x "$BUN_BIN" ]] ||
    fail "Set BUN_BIN to the absolute path to Bun"
  [[ "$VAULT_ROOT" = /* && -d "$VAULT_ROOT" ]] || fail "Set VAULT_ROOT to the absolute vault path"
  [[ "$LEDGER_PATH" = /* && -f "$LEDGER_PATH" && ! -L "$LEDGER_PATH" ]] ||
    fail "Set LEDGER_PATH to the absolute path of the external publication ledger file"
  local vault ledger_dir cli_state
  vault=$(cd -P -- "$VAULT_ROOT" && pwd)
  ledger_dir=$(cd -P -- "$(dirname -- "$LEDGER_PATH")" && pwd)
  [[ "$vault" != / && "$vault/" != "$repo_root/"* && "$repo_root/" != "$vault/"* ]] ||
    fail "Use a vault separate from the backup checkout"
  [[ "$ledger_dir/" != "$repo_root/"* && "$ledger_dir/" != "$vault/"* ]] ||
    fail "Keep the publication ledger outside both the checkout and the vault"
  cli_state=${CLI_STATE_ROOT:-"$repo_root/apps/cli"}
  [[ "$cli_state" = /* && -d "$cli_state" ]] || fail "Set CLI_STATE_ROOT to the absolute CLI state directory"
  cli_state=$(cd -P -- "$cli_state" && pwd)
  [[ "$cli_state/" != "$vault/"* ]] ||
    fail "Keep live CLI state outside the vault"
  local database
  for database in .translate-glossary.db .translate-tracking.db; do
    [[ -f "$cli_state/$database" && -s "$cli_state/$database" ]] ||
      fail "Missing or empty SQLite input: $cli_state/$database"
  done

  stage=$(mktemp -d "${TMPDIR:-/tmp}/howardism-private-backup.XXXXXXXX")
  trap 'rm -rf -- "$stage"' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  stage=$(cd -P -- "$stage" && pwd)
  [[ "$stage/" != "$vault/"* ]] || fail "Keep the backup temporary directory outside the vault"
  (
    cd -- "$repo_root"
    PATH="$(dirname -- "$BUN_BIN"):$PATH"
    export PATH
    "$BUN_BIN" run content:backup-local --root "$cli_state" --destination "$stage/local-state"
  )
  "$BUN_BIN" "$script_dir/finalize-state.ts" "$stage/local-state"
  cp -- "$ledger_dir/${LEDGER_PATH##*/}" "$stage/publication-ledger.json"
  cd -- "$stage"

  local candidates parent snapshot
  candidates=$(run_restic snapshots --json --host "$BACKUP_HOST" --tag "$tag")
  parent=$("$BUN_BIN" "$script_dir/restic-snapshot-id.ts" parent <<< "$candidates")
  set -- --force
  if [[ -n "$parent" ]]; then
    set -- --parent "$parent"
  fi
  run_restic backup --json --host "$BACKUP_HOST" --tag "$staging_tag" --group-by host,tags "$@" \
    --iexclude .git --iexclude _system/tools/docling -- "$vault" local-state publication-ledger.json |
    tee "$stage/backup.jsonl"
  snapshot=$("$BUN_BIN" "$script_dir/restic-snapshot-id.ts" backup < "$stage/backup.jsonl")
  run_restic tag --set "$tag" "$snapshot"
  run_restic forget --host "$BACKUP_HOST" --tag "$tag" --group-by host \
    --keep-daily 7 --keep-weekly 8 --keep-monthly 12 --prune
}

mode=${1:-}
case "$mode" in
  after-publish)
    [[ $# = 1 ]] || fail "Usage: private-backup.sh after-publish"
    after_publish
    exit
    ;;
  launch-agent | run | restic) ;;
  *) fail "Usage: private-backup.sh {launch-agent|run|restic} /absolute/config [restic arguments]" ;;
esac

config=${2:-}
if [[ "$mode" = run ]]; then
  rm -f -- "$request"
fi
[[ "$config" = /* && -f "$config" && -r "$config" ]] || fail "Provide a readable absolute config path"
script_dir=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd -P -- "$script_dir/../.." && pwd)

case "$mode" in
  launch-agent)
    [[ $# = 2 ]] || fail "Usage: private-backup.sh launch-agent /absolute/config"
    launch_agent
    ;;
  run)
    [[ $# = 2 ]] || fail "Usage: private-backup.sh run /absolute/config"
    read_config
    backup
    ;;
  restic)
    [[ $# -ge 3 ]] || fail "Provide a restic command"
    read_config
    run_restic "${@:3}"
    ;;
esac
