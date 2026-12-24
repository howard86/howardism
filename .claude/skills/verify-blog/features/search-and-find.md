# Search and find

A reader searches the whole site from any page, or finds a word inside the open article.

## Sub-features

- `search-shortcut`: Cmd+K or Ctrl+K opens the search dialog.
- `search-empty`: a query with no match shows `No results found.`
- `search-open`: a result opens its article.
- `find-step`: **Next match** moves to the second match and scrolls it into view.
- `find-close`: **Close find** removes the find bar.

## How to get to it (user POV)

- Press Cmd+K or Ctrl+K on any page.
- Choose the magnifier in the header. Its accessible name is `Search site`.
- To find a word in an article, open search there, type the word, choose **This article**, then **Go to first match**.

## Driving it with drive

```sh
bun run --cwd apps/blog drive search --evidence <dir>
bun run --cwd apps/blog drive find --evidence <dir>
```

- **Search.** The journey opens the dialog with the shortcut and types a query with no match. It then opens the dialog with the button, types the first article's title and chooses the result. `search-empty.png` and `search-results.png` show the two dialogs. `search-after.png` shows the article.
- **Find.** The journey finds `summary` in the first article and moves to the second match. `observed.status` reads `2 of <count>`. `find-match.png` shows the highlighted word.

## Gotchas

- The search box is named `Search site` on most pages and `Search or find in this article` on an article.
- **This article** reads 0 until you choose it.
- Find also counts matches inside the collapsed **Sources** section and does not open it. For the query `the`, the bar reads `1 of 1195` and the page does not move. That is a bug in the site. The journey uses `summary` because its matches are in visible text.
- `find` needs at least two visible matches for `summary` in the first article of the list.
