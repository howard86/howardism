# Shelf and offline

A reader saves an article for later and finds it on the Shelf. A reader can also save articles offline, read them without a network, and move them between browsers as a `.howardism` file.

## Sub-features

- `shelf-save`: **Save for later** adds the article to the **Saved** tab, and it survives a reload.
- `shelf-remove`: the same button on the Shelf removes it.
- `offline`: `apps/blog/scripts/check-offline.ts` is the list of what the offline check proves.

## How to get to it (user POV)

- Choose the bookmark on a row of `/articles/`, then **Shelf** in the header, then **Saved**.
- Choose **Save** under an article title. No journey drives this button.
- Choose **Save offline** on an article, then open `/shelf/`. Only `test:offline` drives this path.

## Driving it with drive

```sh
bun run --cwd apps/blog drive shelf --evidence <dir>
mkdir -p <dir>
bun run test:offline > <dir>/test-offline.log 2>&1
```

- **Saved list.** `shelf-saved.png` shows the article in the **Saved** tab after a reload. `shelf-after.png` shows the Shelf after the removal.
- **Offline.** The check passes when it exits 0. The log then ends with `Verified <count> offline Shelf entries after site import` and the two linked articles. It saves no screenshots.

## Gotchas

- `test:offline` replaces `apps/blog/out` with a build that has offline reading on and a throwaway signing key. Run it last, or run Launch again before the next journey.
- The default build has no signing key, so it shows no **Save offline** button.
- The tab names contain the count, such as `Saved 1`.
- The **History** tab fills only after a reader gets past the opening of an article. No journey drives it.
