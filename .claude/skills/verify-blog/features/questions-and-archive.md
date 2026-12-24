# Questions and archive

A reader filters the open questions from the wiki and opens the article behind one. A reader also browses what each past release added or revised.

## Sub-features

- `questions-triage`: a triage button shows as many lines as its own count.
- `questions-domain`: a domain button narrows the list further.
- `questions-search`: `/` moves focus to the search box, and the query survives a reload because it is in the URL.
- `questions-clear`: **Clear filters →** restores the full list.
- `questions-open`: a concept title opens its article.
- `archive-issue`: an older issue expands and shows its articles.
- `archive-open`: an article in an issue opens.

## How to get to it (user POV)

- Choose **Questions** in the header.
- Choose **Shelf** in the header, then **Release archive →**.

## Driving it with drive

```sh
bun run --cwd apps/blog drive questions --evidence <dir>
bun run --cwd apps/blog drive archive --evidence <dir> --url https://www.howard86.com
```

- **Questions.** The journey starts at `/questions/`. `observed` holds the line count after each filter. `questions-filtered.png` and `questions-query.png` show the filtered list and the search.
- **Archive.** The journey starts at `/shelf/` and expands the oldest issue. `archive-issue.png` shows its articles, and `archive-after.png` shows the opened article.

## Gotchas

- The public sample has no releases, so `archive` fails on the default build with `this build has no releases`. Against the public site it proves the deployed commit, not your change. Say so in your report.
- A domain button counts open questions only. The line count also includes resolved ones, so the two numbers can differ.
- The questions load after the page. Wait for the line count, not for the heading.
