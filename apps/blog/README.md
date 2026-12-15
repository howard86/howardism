# Howardism blog

From the repository root, run `bun install` and `bun run content:prepare`, then `bun run --cwd apps/blog dev`. The default sample supports local development. The production Pages site serves the curated release at `www.howard86.com`.

## Offline reading

Run `bun run test:offline` from the repository root with Chrome installed. This rebuilds the static export, signs it with a disposable in-memory Ed25519 key and tests offline navigation and Shelf transfer in isolated browser profiles.

The Pages workflow enables offline reading when `OFFLINE_PUBLIC_KEYS` is configured in the `github-pages` environment. Run this once in a private terminal for initial setup. It sends the private PKCS8 key directly to the environment secret and prints no key material.

```sh
(
  set -euo pipefail
  set +x
  key=$(openssl genpkey -algorithm Ed25519)
  public=$(printf '%s\n' "$key" | openssl pkey -pubout -outform DER | openssl base64 -A)
  printf '%s\n' "$key" | openssl pkcs8 -topk8 -nocrypt -outform DER | openssl base64 -A |
    gh secret set OFFLINE_PRIVATE_KEY --env github-pages --repo howard86/howardism
  gh variable set OFFLINE_KID --body reader-1 --env github-pages --repo howard86/howardism
  gh variable set OFFLINE_PUBLIC_KEYS --body "{\"reader-1\":\"$public\"}" --env github-pages --repo howard86/howardism
)
```

For rotation, add the new key ID and base64 SPKI public key to the existing JSON map and deploy it before switching the private key and `OFFLINE_KID`. Keep earlier public keys that you still trust in `NEXT_PUBLIC_OFFLINE_KEYS` (the `OFFLINE_PUBLIC_KEYS` variable) so older issue bundles keep importing. To revoke a key, remove its `kid` from the map. Bundles signed with that key will fail to import.

The Pages job publishes signed `.howardism` downloads as versioned GitHub Release assets before deploying the corresponding site. **Export shelf** contains only your offline articles by default. Reading history, your saved list and your reading position are opt-in checkboxes, each off until ticked. Importing a file shows a preview of what it adds before anything is applied. The selected articles can still reveal your interests. Share an official archive download to avoid sharing your personal selection.

Use **Save offline** on an article or issue to save the currently available articles in this browser. Visits alone only affect reading history. Issue counts cover currently public articles, regardless of saved revision.

On `/archive`, choose an issue bundle for its new and revised articles, or the full `.howardism` archive for the current collection. Open `/shelf` → **Offline reading** → **Import .howardism** to merge a bundle with your saved articles. Newer saved copies take precedence. The Markdown ZIP contains the public MDX collection, available translations and referenced images as of that issue. Unzip it separately.

An issue can appear in history without ever having had a download. When all signing keys are removed, Pages publishes a replacement worker that stops offline service and unregisters itself when installed.
