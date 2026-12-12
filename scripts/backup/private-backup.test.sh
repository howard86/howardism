#!/bin/bash
set -euo pipefail
umask 077

script="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/private-backup.sh"
bun=$(command -v bun)
export TEST_RESTIC_BIN="${TEST_RESTIC_BIN:-$(command -v restic)}"
[[ -x "$TEST_RESTIC_BIN" ]]
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
temp=$(cd -P -- "$temp" && pwd)
export HOME="$temp/test home & settings"
export TMPDIR="$temp/staging"
export PATH="$temp/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export TEST_REPO="$temp/repository"
export TEST_COMMANDS="$temp/restic-commands"
state="$HOME/Library/Application Support/howardism-private-backup"
vault="$temp/wiki vault"
cli="$temp/CLI state"
config="$state/config"
ledger="$temp/external ledger.json"

mkdir -p "$temp/bin" "$TMPDIR" "$state/queue" "$cli" "$vault/notes/.git" \
  "$vault/.git" "$vault/_system/tools/docling" "$vault/_system/tools/keep"
printf 'private note\n' > "$vault/notes/Private.md"
printf 'excluded\n' > "$vault/.git/HEAD"
printf 'excluded\n' > "$vault/notes/.git/HEAD"
printf 'excluded\n' > "$vault/_system/tools/docling/cache"
printf 'included\n' > "$vault/_system/tools/keep/tool.md"
printf '{"releases":[]}\n' > "$ledger"
printf '{"terms":[]}\n' > "$cli/.translate-glossary.json"

cat > "$temp/bin/security" <<'EOF'
#!/bin/bash
set -euo pipefail
[[ "$1 $2 $3 $4 $5" = 'find-generic-password -w -s dev.howardism.private-backup -a' ]]
[[ "$7" = "$HOME/Library/Keychains/login.keychain-db" ]]
if [[ "${TEST_KEYCHAIN_MISSING:-}" = "$6" ]]; then
  exit 44
fi
case "$6" in
  r2-access-key-id) echo fixture-access ;;
  r2-secret-access-key) echo fixture-secret ;;
  restic-password) echo fixture-password ;;
  *) exit 1 ;;
esac
EOF
cat > "$temp/bin/launchctl" <<'EOF'
#!/bin/bash
set -euo pipefail
[[ "$*" = "print gui/$(id -u)/dev.howardism.private-backup" && "${TEST_JOB_LOADED:-}" = yes ]]
EOF
cat > "$temp/bin/restic-proxy" <<'EOF'
#!/bin/bash
set -euo pipefail
[[ "$AWS_ACCESS_KEY_ID" = fixture-access && "$AWS_SECRET_ACCESS_KEY" = fixture-secret ]]
[[ "$RESTIC_PASSWORD" = fixture-password ]]
[[ -z "${AWS_SESSION_TOKEN:-}${AWS_SECURITY_TOKEN:-}${RESTIC_PASSWORD_FILE:-}${RESTIC_PASSWORD_COMMAND:-}${RESTIC_REPOSITORY_FILE:-}" ]]
[[ "${*:1:6}" = '-r s3:https://00000000000000000000000000000000.r2.cloudflarestorage.com/disposable-backups -o s3.region=auto -o s3.bucket-lookup=path' ]]
shift 6
printf '%s\n' "$1" >> "$TEST_COMMANDS"
case "$1" in
  backup)
    [[ "${*:2:7}" = '--json --host fixture-mac --tag howardism-private-backup-staging --group-by host,tags' ]]
    if [[ "${TEST_PARTIAL_BACKUP:-}" = yes ]]; then
      set -- "$@" "$TEST_REPO/missing-source"
    fi
    ;;
  tag)
    [[ "$2 $3" = '--set howardism-private-backup' && "$4" =~ ^[a-f0-9]{64}$ && $# = 4 ]]
    ;;
  forget)
    [[ "$*" = 'forget --host fixture-mac --tag howardism-private-backup --group-by host --keep-daily 7 --keep-weekly 8 --keep-monthly 12 --prune' ]]
    ;;
esac
exec "$TEST_RESTIC_BIN" -r "$TEST_REPO" "$@"
EOF
chmod +x "$temp/bin/"*

cat > "$config" <<EOF
VAULT_ROOT=$vault
LEDGER_PATH=$ledger
CLI_STATE_ROOT=$cli
BUN_BIN=$bun
RESTIC_BIN=$temp/bin/restic-proxy
R2_ACCOUNT_ID=00000000000000000000000000000000
R2_BACKUP_BUCKET=disposable-backups
BACKUP_HOST=fixture-mac
EOF

/bin/bash "$script" launch-agent "$config" > "$temp/agent.plist"
plutil -lint "$temp/agent.plist"
[[ "$(plutil -extract QueueDirectories.0 raw -o - "$temp/agent.plist")" = "$state/queue" ]]
[[ "$(plutil -extract ProgramArguments.3 raw -o - "$temp/agent.plist")" = "$config" ]]
[[ "$(plutil -extract StartCalendarInterval.Hour raw -o - "$temp/agent.plist")" = 3 ]]
[[ "$(plutil -extract StartCalendarInterval.Minute raw -o - "$temp/agent.plist")" = 0 ]]
/bin/bash "$script" after-publish
[[ ! -e "$state/queue/published" ]]
rmdir "$state/queue"
TEST_JOB_LOADED=yes /bin/bash "$script" after-publish 2> "$temp/queue.log"
grep -q 'Warning: could not queue private backup' "$temp/queue.log"
mkdir "$state/queue"
TEST_JOB_LOADED=yes /bin/bash "$script" after-publish
[[ -f "$state/queue/published" ]]

if /bin/bash "$script" run "$config" > "$temp/missing-state.log" 2>&1; then
  echo 'Backup unexpectedly accepted an empty CLI state directory' >&2
  exit 1
fi
[[ ! -e "$TEST_COMMANDS" && ! -e "$state/queue/published" ]]
grep -q 'Missing or empty SQLite input: .*\.translate-glossary\.db' "$temp/missing-state.log"

export AWS_ACCESS_KEY_ID=unrelated AWS_SECRET_ACCESS_KEY=unrelated AWS_SESSION_TOKEN=unrelated
export AWS_SECURITY_TOKEN=unrelated RESTIC_PASSWORD_FILE=unrelated RESTIC_PASSWORD_COMMAND=unrelated
export RESTIC_REPOSITORY_FILE=unrelated
/bin/bash "$script" restic "$config" init
"$bun" -e '
  import { Database } from "bun:sqlite";
  import { statSync } from "node:fs";
  import { join } from "node:path";
  const [root, script, config] = process.argv.slice(1);
  const databases = [".translate-glossary.db", ".translate-tracking.db"].map((name) => {
    const path = join(root, name);
    const database = new Database(path);
    database.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;");
    database.exec("CREATE TABLE fixture (value TEXT); INSERT INTO fixture VALUES (\"committed WAL\");");
    if (statSync(path + "-wal").size <= 32) process.exit(1);
    return database;
  });
  const result = Bun.spawnSync(["/bin/bash", script, "run", config], {
    stdout: "inherit",
    stderr: "inherit",
  });
  for (const database of databases) database.close();
  process.exit(result.exitCode);
' "$cli" "$script" "$config"
[[ "$(cat "$TEST_COMMANDS")" = $'init\nsnapshots\nbackup\ntag\nforget' ]]
/bin/bash "$script" restic "$config" check
/bin/bash "$script" restic "$config" restore latest --host fixture-mac --tag howardism-private-backup \
  --target "$temp/restore" --verify
restored_vault="$temp/restore$vault"
cmp "$vault/notes/Private.md" "$restored_vault/notes/Private.md"
cmp "$vault/_system/tools/keep/tool.md" "$restored_vault/_system/tools/keep/tool.md"
[[ ! -e "$restored_vault/.git" && ! -e "$restored_vault/notes/.git" ]]
[[ ! -e "$restored_vault/_system/tools/docling" ]]
cmp "$ledger" "$temp/restore/publication-ledger.json"
cmp "$cli/.translate-glossary.json" "$temp/restore/local-state/.translate-glossary.json"
"$bun" -e '
  import { Database } from "bun:sqlite";
  import { join } from "node:path";
  const root = process.argv[1];
  const inventory = await Bun.file(join(root, "inventory.json")).json();
  if (inventory.length !== 3) process.exit(1);
  for (const entry of inventory) {
    const file = Bun.file(join(root, entry.name));
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength !== entry.bytes || Bun.SHA256.hash(bytes, "hex") !== entry.sha256) {
      process.exit(1);
    }
    if (!entry.name.endsWith(".db")) continue;
    const database = new Database(file.name, { readonly: true });
    const row = database.query("SELECT value FROM fixture").get();
    const integrity = database.query("PRAGMA integrity_check").get();
    database.close();
    if (row?.value !== "committed WAL" || integrity?.integrity_check !== "ok") process.exit(1);
  }
' "$temp/restore/local-state"
[[ ! -e "$temp/restore/local-state/.translate-glossary.db-wal" ]]
[[ ! -e "$temp/restore/local-state/.translate-tracking.db-wal" ]]
[[ ! -e "$temp/restore/local-state/.translate-glossary.db-shm" ]]
[[ ! -e "$temp/restore/local-state/.translate-tracking.db-shm" ]]

mv "$cli/.translate-tracking.db" "$temp/tracking.db"
if /bin/bash "$script" run "$config" > "$temp/missing-state.log" 2>&1; then
  echo 'Backup unexpectedly accepted CLI state without the tracking database' >&2
  exit 1
fi
grep -q 'Missing or empty SQLite input: .*\.translate-tracking\.db' "$temp/missing-state.log"
mv "$temp/tracking.db" "$cli/.translate-tracking.db"

if TEST_PARTIAL_BACKUP=yes /bin/bash "$script" run "$config"; then
  echo 'Backup unexpectedly passed after restic reported an incomplete snapshot' >&2
  exit 1
else
  [[ $? = 3 ]]
fi
[[ "$(cat "$TEST_COMMANDS")" = $'init\nsnapshots\nbackup\ntag\nforget\ncheck\nrestore\nsnapshots\nbackup' ]]
/bin/bash "$script" restic "$config" snapshots --json > "$temp/after-partial.json"
/bin/bash "$script" run "$config"
/bin/bash "$script" restic "$config" snapshots --json > "$temp/after-recovery.json"
"$bun" -e '
  const [partialPath, recoveryPath] = process.argv.slice(1);
  const completeTag = "howardism-private-backup";
  const stagingTag = "howardism-private-backup-staging";
  const partial = await Bun.file(partialPath).json();
  const recovery = await Bun.file(recoveryPath).json();
  const previous = partial.find((snapshot) => snapshot.tags.includes(completeTag));
  const staging = partial.find((snapshot) => snapshot.tags.includes(stagingTag));
  if (partial.length !== 2 || !previous || !staging) process.exit(1);
  const recovered = recovery.find(
    (snapshot) => snapshot.parent === previous.id && snapshot.tags.includes(completeTag)
  );
  if (
    recovery.length !== 3 ||
    !recovered ||
    !recovery.some((snapshot) => snapshot.id === staging.id && snapshot.tags.includes(stagingTag))
  ) process.exit(1);
' "$temp/after-partial.json" "$temp/after-recovery.json"
if TEST_KEYCHAIN_MISSING=restic-password /bin/bash "$script" run "$config"; then
  echo 'Backup unexpectedly passed without the restic password' >&2
  exit 1
fi
[[ "$(cat "$TEST_COMMANDS")" = $'init\nsnapshots\nbackup\ntag\nforget\ncheck\nrestore\nsnapshots\nbackup\nsnapshots\nsnapshots\nbackup\ntag\nforget\nsnapshots' ]]
[[ -z "$(ls -A -- "$TMPDIR")" ]]
