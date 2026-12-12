# Private authoring backups

This macOS LaunchAgent takes a restic snapshot of the raw vault, both translation
SQLite databases, the optional glossary JSON, and the external publication
ledger. Vault paths named `.git` and `_system/tools/docling` are excluded.
Backups go to an encrypted repository in a dedicated private R2 bucket.

The agent runs daily at 03:00 local time and after a successful publication on
the authoring Mac. Each successful backup applies restic retention for
7 daily, 8 weekly, and 12 monthly snapshots and prunes unreferenced data.
Retention is scoped to the configured host and backup tag.

## Setup

1. Create a separate R2 bucket with public access disabled on both `r2.dev` and
   custom domains. Issue an **Object Read & Write** S3 API token scoped only to
   this bucket. Restic needs delete access for locks and pruning. Leave
   age-based object expiry off for the repository.
2. In the author's **login** keychain, create three generic password items.
   Use `dev.howardism.private-backup` as the service (Keychain Item Name) for
   all three. Set the account and password fields as follows.

   | Account                | Password field                                          |
   | ---------------------- | ------------------------------------------------------- |
   | `r2-access-key-id`     | Dedicated token's S3 Access Key ID                      |
   | `r2-secret-access-key` | Dedicated token's S3 Secret Access Key                  |
   | `restic-password`      | A generated, printable ASCII restic repository password |

   Keep an independent recovery copy of the restic password, the bucket name
   and the R2 account ID. The password is required to recover the repository on
   another Mac. An authorized R2 administrator can issue replacement S3 keys.
3. Install Bun and restic and use a stable monorepo checkout with dependencies
   installed. Run these commands from that checkout under the authoring user.

   ```sh
   umask 077
   script="$PWD/scripts/backup/private-backup.sh"
   state="$HOME/Library/Application Support/howardism-private-backup"
   config="$state/config"
   plist="$HOME/Library/LaunchAgents/dev.howardism.private-backup.plist"
   mkdir -p "$state/queue" "$HOME/Library/LaunchAgents"
   chmod 700 "$state" "$state/queue"
   touch "$config" "$state/backup.log"
   chmod 600 "$config" "$state/backup.log"
   ```

4. Fill in `"$config"` with the local settings. Use literal absolute paths
   with no quotes, shell expansion, or spaces around `=`. Paths can contain
   spaces. `CLI_STATE_ROOT` defaults to `apps/cli` in the agent's checkout.
   Set it explicitly if another checkout owns the live SQLite state.

   ```ini
   VAULT_ROOT=/Users/author/wiki
   CLI_STATE_ROOT=/Users/author/howardism/monorepo/apps/cli
   LEDGER_PATH=/Users/author/howardism/howardism-content-publication-ledger.json
   BUN_BIN=/opt/homebrew/bin/bun
   RESTIC_BIN=/opt/homebrew/bin/restic
   R2_ACCOUNT_ID=00000000000000000000000000000000
   R2_BACKUP_BUCKET=howardism-private-backups
   BACKUP_HOST=authoring-mac
   ```

   Both `.translate-glossary.db` and `.translate-tracking.db` must exist and
   contain data at `CLI_STATE_ROOT`. Use the same ledger path as your
   publication workflow and GC. Keep the ledger outside the vault and the
   checkout. Keep `BACKUP_HOST` stable across checkout moves and machine
   replacements that continue the same backup history.
5. Initialize the new repository interactively. If macOS prompts for Keychain
   access, allow `/usr/bin/security` to read each item without further prompts
   before enabling the unattended job. Use `snapshots` to verify access when
   connecting to an existing repository.

   ```sh
   /bin/bash "$script" restic "$config" init
   /bin/bash "$script" restic "$config" snapshots
   ```

6. Generate and register the LaunchAgent, then start its first backup.

   ```sh
   /bin/bash "$script" launch-agent "$config" > "$plist"
   plutil -lint "$plist"
   launchctl bootstrap "gui/$(id -u)" "$plist"
   launchctl kickstart "gui/$(id -u)/dev.howardism.private-backup"
   ```

   Check `"$state/backup.log"` and run `snapshots` to confirm the first backup.
   The agent needs the author's logged-in macOS session, readable inputs, and
   an unlocked login keychain it can access unattended. The log contains local
   paths and should stay private. Use `launchctl bootout
   "gui/$(id -u)/dev.howardism.private-backup"` to disable scheduled and
   post-publication backups.

## Publication hook

Merge the publication ledger PR before enabling the agent so the publishing
CLI saves the current release to the external ledger. The production CLI
calls `/bin/bash scripts/backup/private-backup.sh after-publish` from the
monorepo root after it verifies the release, saves the ledger, and writes the
success JSON to stdout. Queue errors are warnings on stderr and preserve
the publication's successful exit status. The helper returns immediately
on other platforms and when the job is absent from the local GUI launchd
domain.

When the job is loaded, the hook adds a marker to its launchd queue. The agent
removes the marker before reading the inputs. A publication finishing during
a backup can queue another run, and several publications waiting at once
share the next snapshot. Check the log for export, snapshot, or prune errors.
The next schedule or publication retries the backup. After repairing an error,
you can also run `launchctl kickstart` again.

Restic writes new snapshots with the `howardism-private-backup-staging` tag.
On success the agent promotes the reported snapshot ID to
`howardism-private-backup` before running retention. Completed snapshots are
eligible for automated retention, backup parent selection, and routine
restore. A failed run can leave a staging snapshot for inspection. To reclaim
its space, review `snapshots --tag howardism-private-backup-staging` and use
`forget SNAPSHOT_ID --prune` on the confirmed staging snapshot while the job
is idle.

## Restore rehearsal

On a recovery Mac, recreate the Keychain items with the repository password
and dedicated R2 credentials. Use the configuration and wrapper from setup
and select a completed snapshot ID for your `BACKUP_HOST` and the
`howardism-private-backup` tag. Use the backup log to identify successful runs.

```sh
/bin/bash "$script" restic "$config" snapshots --tag howardism-private-backup
/bin/bash "$script" restic "$config" check
restore_to=$(mktemp -d "${TMPDIR:-/tmp}/howardism-restore.XXXXXXXX")
/bin/bash "$script" restic "$config" restore "$snapshot_id" --target "$restore_to" --verify
```

- Inspect the restored vault under its original absolute path below
  `"$restore_to"`. Open representative notes and attachments.
- Compare the byte counts and SHA-256 hashes in
  `"$restore_to/local-state/inventory.json"` with the restored files.
  Run `sqlite3 "$restore_to/local-state/.translate-glossary.db" 'PRAGMA integrity_check;'`
  and repeat for `.translate-tracking.db`. Both should report `ok`.
- Review `"$restore_to/publication-ledger.json"` before replacing the external
  ledger. Stop writers and preserve the current files before replacing the
  vault or CLI state. Move any old SQLite `-wal` and `-shm` files aside with
  their original database before copying the standalone restored copy into
  place. Resume publication and GC only after checking the restored ledger
  against the production release state.

Each SQLite image includes committed WAL data at the time that database was
exported. The vault, databases, and ledger are read separately. For a rehearsal
that needs them from the same quiet interval, pause writes before starting the
backup.

Run the local integration check with
`/bin/bash scripts/backup/private-backup.test.sh`. It uses real restic with a
disposable local repository and simulates Keychain and launchd.
