# R2 content migration

Production content moves out of Git into immutable, content-addressed releases on
R2. A build prepares and verifies the pinned release before Next.js runs.

The migration deliberately adds no database, CMS, Worker, content API or runtime
MDX compilation. Readers never reach R2.

## Invariants

These are the rules the code depends on but doesn't explain.

- **Authoring and builds use separate roots.** Authoring happens in an external
  root (`CONTENT_ROOT`), and builds only ever materialize into `apps/blog/src`.
  If they shared a root, preparing a preview could overwrite or prune the next
  production publication.
- **The R2 hash is only for transport integrity.** It never replaces the
  `sourceHash` that drives translation staleness.
- **Production never falls back.** A failed download or verification aborts the
  build. It never substitutes the sample or another release.
- **No age-only lifecycle rule on `objects/`.** Objects are shared across
  releases, so an old object can still belong to the current release. Deletion
  goes through reference-based GC only.

## External setup

None of this is in the repo.

**Cloudflare.** Two buckets:

- `howardism-content-prod`: private, Standard storage, with no custom domain and
  no `r2.dev` URL.
- `howardism-content-fixtures`: public. Its `r2.dev` endpoint is rate limited,
  so attach a custom domain if preview traffic grows, then update the sample pin
  URL.

Bucket-scoped S3 tokens:

| Token             | Permission                              | Lives in                                                                                                                                      |
| ----------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Full publisher    | Read & Write on `-prod` and `-fixtures` | macOS keychain item `howardism-r2-publisher`, read by `../bin/with-r2 publisher`                                                              |
| Full build        | Read only on `-prod`                    | `github-pages` and `content-integration` GitHub environments, keychain item `howardism-r2-build`                                              |
| Fixture publisher | Read & Write on `-fixtures`             | `../.r2-fixture-publisher.env`, mode 0600 — its key pair is blank; the sample is published with the full publisher's pair instead (see below) |

The S3 keys come only from the dashboard (R2 → Manage API tokens): Wrangler's
OAuth login handles bucket admin and cannot issue them. Never put keys in a PR,
a chat or `NEXT_PUBLIC_*`. R2 is metered, and usage alerts are not billing caps.

**GitHub.** Restrict deployments to the branch `main` in both
`content-integration` and `content-release-status`. The
`content-integration` environment needs required reviewers and the read-only
R2 keys. Reviewers authorize the exact candidate before it runs with those
keys. The PR-triggered release check has no R2 access.

Install a dedicated GitHub App on this repository with only repository
**Commit statuses: Read and write** permission. Set its ID in
`CONTENT_RELEASE_APP_ID` and its private key in
`CONTENT_RELEASE_APP_PRIVATE_KEY` in the `content-release-status` environment.
In the `main` branch protection or ruleset, require the
`content-release-gate` status with that App as its expected source and enforce
the rule on the delivery app's merges. The status applies to GitHub's PR test
merge commit. If the base or head changes, the previous status cannot satisfy
the rule for the new merge commit. If another PR lands while yours is open,
dispatch `content-release.yml` from `main` to check the new merge commit.
Configure the status after the workflows and their supporting script are on
`main`.

**Domains.** Keep the canonical Pages hostname DNS-only in Cloudflare so GitHub can verify it and renew its certificate. Preserve the `howardism.dev` registrar forwards and Mailgun records when editing the legacy domain.

## Publishing

Stage an indexed article's retirement by deploying it as `unlisted` first. Mark it `local` in a subsequent release and record only previously published locales in `retiredLocales`. The author decides which URLs qualify.

Import into the authoring root, never into `apps/blog/src`. Use the same
authoring root as `--maintenance-root` for publish and GC apply. They share a
maintenance lock local to one machine. Publishing content identical to the
current release returns the same digest and updates the same publication ledger
row. Publish leaves the current pin alone. `content:pin --release DIGEST`
verifies the release, records it as current in the ledger, and replaces the
checkout's `apps/blog/content.lock.json`.

Back up what releases don't carry: the raw wiki and the CLI's SQLite state.
Keep a second copy off the authoring machine. Rehearse a restore by exporting
into a fresh root and comparing inventory digests.

The fixture bucket is public, so it holds only the reduced sample: never a full
release, authoring history, credentials or SQLite files.

Publish the sample with the full publisher's key pair, mapped onto the names
`fixtures-publish` reads:

```sh
../bin/with-r2 publisher -- sh -c 'R2_FIXTURE_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" R2_FIXTURE_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" exec bun run content:fixtures-publish --root <fixtures root> --bucket howardism-content-fixtures'
bun run content:fixtures-pin --release <digest> --public-base-url <publicBaseUrl from content.sample.lock.json>
```

`content:fixtures` re-selects its 16 articles from the current corpus, so on a
grown corpus it picks a different set than the published sample. To change
only the sample's files, rebuild the fixture root from the materialized sample
(`content/{articles,articles-zh-TW,assets}`, the seven `data/*.json`, and
`.content-coverage.json` as `coverage.json`) and confirm it packs to the pinned
digest before editing it.

### Release history

`bun run content:history [--root DIR] [--date YYYY-MM-DD]` diffs the authoring
root's English corpus against the last recorded state and appends a release to
`data/release-history.json` (the homepage's "what changed" feed). Run it once
per content release, after `import:wiki` and the `build:*` steps and before
`content:pack`. Re-running on the same date re-records that release. On a new
date, a run with nothing new, revised or resolved writes nothing. Releases pinned before the
manifest existed stay valid: `content:prepare` materializes an empty history.
`--seed-git REPO [--out FILE]` rebuilds the history from the git log of the
corpus (last commit per date), for the one-time backfill.

Keep the pre-recording history until the candidate is approved. If every change
is reverted on the same UTC date, recording stops with an error. Restore that copy for an unpublished issue
(restore the absence of the file for a first recording). For a published issue,
preserve the record and record corrections on a later date. Git backfill creates
history entries only. It cannot reconstruct the original signed exports.

### From candidate to reader downloads

1. After recording history, run `bun run content:pack --root "$CONTENT_ROOT" --destination "$CANDIDATE"` with a new destination. Review `snapshot/` and `release.json` together. Keep the candidate digest for comparison.
2. With publisher credentials, run `bun run content:publish --candidate "$CANDIDATE" --maintenance-root "$CONTENT_ROOT" --base "$BASE_DIGEST"` using the previous R2 digest. Reserve `--initial` for the first publication. Investigate unexpected deletions before proceeding.
3. Check that `publishedReleaseSha256` matches the candidate. With read credentials, run `bun run content:pin --release "$DIGEST"` for that digest. Review the lock change and verify the Pages build as described below. In the delivery app, approve only when the required `content-release-gate` status is green on the current merge commit.
4. The Pages build on `main` prepares the pin and runs `content:edition`. Configure signing in the `github-pages` environment as described in the [blog README](../../apps/blog/README.md). Without public keys the archive can deploy without downloads.
5. For signed issues, the `bundles` job verifies and publishes downloads before deployment. A matching trusted publication can be reused even when the application commit changes. Otherwise look for `content-N-RUN-ATTEMPT` with the issue and full bundles, Markdown ZIP, `edition.json` and `SHA256SUMS`. A failed deployment can leave a valid publication available for the next run.
6. After deployment verification, `prune` checks the live edition tag before retiring superseded full bundles. A tag mismatch means cleanup was skipped. Check the deployed revision and `/edition.json` before retrying. Historical issue bundles and ZIPs should remain available.

For a read-only check of published editions, run
`GITHUB_REPOSITORY=howard86/howardism bun run content:edition preflight`
with `gh` authenticated for repository read access. This checks the published
edition manifests against GitHub asset sizes and digests. A retired full bundle
can be absent. If a historical asset fails
validation, compare the reported tag and filename against its original release
manifest and checksums. Recover the original verified bytes before retrying
the build. Do not regenerate a historical issue from today's content or remove
its tag to bypass verification.

## Verifying a Pages release

`content-integration.yml` builds the pinned release as `pages.yml` does, with
the same size limit, redirects and `pages:verify`. It also scans the export for
the R2 keys and publishing code, and deploys nothing. Check the commit, release
digest and export size in the job summary.

Open the failing `content-release-gate` status to find the commands below with
the PR number and exact merge SHA filled in. Dispatch the full build from
`main`, review the candidate, and approve its environment job. After the build
passes, dispatch a fresh check from `main`.

```sh
gh workflow run content-integration.yml --ref main -f pull_request="$PR_NUMBER" -f merge_sha="$MERGE_SHA"
gh workflow run content-release.yml --ref main -f pull_request="$PR_NUMBER"
```

If the base or head moved, the fresh check reports the new merge SHA. Build
that merge commit before approving the release.

After `pages.yml` deploys, set `DEPLOYED_SHA` to the full commit SHA and run the
command below from that checkout. The verifier compares the live marker with
the commit and the checkout's content lock.

```sh
bun run content:verify-deployment --url https://www.howard86.com --commit "$DEPLOYED_SHA"
```

Check the deployed article and translation routes, graph interaction, and
search in a browser.

## Cutover

`apps/blog/src/content/` and the seven generated manifests in
`apps/blog/src/data/` are untracked and ignored; every build materializes them
from the pinned release. Their old revisions remain in Git history until a
separately authorized rewrite strips them.

Content rollback to a previous release can't be rehearsed until a second
release exists.

## Rollback

| Incident                       | Response                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| Content regression             | Run `content:pin --release DIGEST` for a retained compatible release and rebuild      |
| Renderer or schema regression  | Roll application and content back together; an older manifest may not suit newer code |
| Activation fails               | Redeploy the previous known-good Pages revision and verify its marker and routes      |
| Build can't read R2            | Keep the running deployment and retry after the repair                                |
| Credential compromise          | Rotate the keys, review writes, and re-verify digests before publishing again         |
| Retained release won't rebuild | Restore it from backup, record what was missing, and suspend GC                       |

## Retention

Publish, pin, acceptance, backfill, and GC use the private
`howardism-content-publication-ledger.json` beside the main Git checkout. Linked
worktrees share that default. Use `--ledger FILE` on every command for a
different ledger. Each release's `publishedAt` comes from the R2 manifest's
`LastModified`. An existing timestamp keeps its fractional seconds when a
HEAD response reports the same whole second. Publish records new digests as
candidates. Pin promotes the selected digest and preserves its rollback flag.
Pin and backfill clear `gcApproved` whenever they change the current digest.

Run the backfill from the checkout whose full content pin you intend to use
for GC. Load the private bucket's read credentials first.

```sh
bun apps/cli/src/content/index.ts ledger-backfill
```

Pass `--seed-git REPO` to use another checkout. Backfill reads distinct full
release digests from the source checkout's Git history reachable from `HEAD`
and from its working content lock. It checks all these manifests in R2 before
merging the results into the ledger. Existing rows outside that history are
retained. A missing historical manifest is tolerated when its digest already
has a ledger row and is outside retention. An incomplete Git history, an
invalid lock, missing metadata, or an unknown or protected missing manifest
aborts the update.

Both GC modes require the ledger's current digest to match the invoking
checkout's `apps/blog/content.lock.json`. A new ledger created by publish has
an unset current digest until pin or backfill sets it. If a pin is interrupted
between replacing the ledger and the content lock, rerun the intended pin
before reviewing another GC plan. Both modes also refuse to proceed if R2
inventory contains a release manifest absent from the ledger, even within the
seven-day grace period, or a manifest newer than its ledger entry. If
publishing uploaded that manifest before its ledger write failed, rerun
publication to record it. Use the checkout whose pin serves production when
planning and applying GC.

Live GC stays off until stability is observed, a restore is demonstrated and a
dry-run plan is approved. Before applying a plan, freeze publish, pin, and
backfill on every host and pause manual edits to the content lock and ledger.
Apply rechecks the ledger and pin before each delete. Local locks only
coordinate commands using the same ledger on one machine. A pin older than the
retention window may need a restore from backup.
