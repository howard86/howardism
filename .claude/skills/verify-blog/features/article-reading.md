# Article reading and preferences

A reader picks an article from the list, on a phone or a desktop, and sets the theme, the text size, the line spacing, the line width and focus mode. The browser keeps those settings.

## Sub-features

- `list-phone`: a title that wraps on a phone fills at least half of its row.
- `list-open`: a title in the list opens the article with that heading.
- `preferences-apply`: each setting changes the article text or the page colours.
- `preferences-persist`: the theme and text settings survive a reload.
- `focus-mode`: focus mode turns on, and **Exit focus mode** turns it off.

## How to get to it (user POV)

- Choose **Articles** in the header, then a title.
- Choose the **Aa** button in the header of an article. Its accessible name is `Display and language`.
- Choose **Preferences** in the header of `/essays/` and the other journal pages. No journey drives this panel.

## Driving it with drive

```sh
bun run --cwd apps/blog drive article-list --evidence <dir>
bun run --cwd apps/blog drive preferences --evidence <dir>
```

- **List on a phone.** `observed.wrapped` lists each wrapped title with its share of the row. `article-list-rows.png` shows the rows. `article-list-after.png` shows the opened article.
- **Preferences.** The journey picks Dark, S, relaxed spacing and 62 ch, turns focus mode on and off, then reloads. `observed.before` and `observed.after` hold the computed background, font size, line height and paragraph width. `preferences-settings.png` shows the panel, `preferences-focus.png` shows focus mode, and `preferences-after.png` shows the page after the reload.

## Gotchas

- The theme options are radios in a `radiogroup` named `Select theme`, not in a `group`.
- The settings panel closes when focus mode turns on.
- 72 ch gives an article the same paragraph width as 67 ch at 1024 px to 1920 px, because a container limits the column. Use 62 ch to see a change.
- **Tap to scroll** works on touch devices only. No journey drives it.
