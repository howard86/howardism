# Language switch

A reader moves between the English original and the Traditional Chinese translation of an article, and sets the reading language of the journal pages.

## Sub-features

- `language-index`: the settings panel on `/articles/` links to the Chinese article list.
- `language-article`: a translated article links to its original, and the original links back.
- `journal-toggle`: the **繁中** button changes the journal pages to Chinese.
- `journal-persist`: the journal language survives a reload.

## How to get to it (user POV)

- Choose **Aa** on `/articles/`, then **繁體中文文章 →**.
- Choose **English →** above the title of a translated article.
- Choose **繁體中文 →** above the title of an original. The journey checks that this link is there and does not follow it.
- Choose **Aa** on an article, then the other language. No journey drives this link.
- Choose **繁中** in the header of `/essays/` and the other journal pages. No journey drives **EN**, which switches back.

## Driving it with drive

```sh
bun run --cwd apps/blog drive language --evidence <dir>
bun run --cwd apps/blog drive journal-language --evidence <dir>
```

- **Article.** The journey opens the Chinese list, opens its first article and follows **English →**. `observed` holds both URLs and the share of Chinese characters in each article. `language-chinese.png` and `language-after.png` show the two versions.
- **Journal pages.** The journey starts at `/essays/`, chooses **繁中** and reloads. `observed` holds both page headings.

## Gotchas

- The journal pages change language in a short transition. Wait until the button is pressed before you reload, or the choice is lost.
- `<html lang>` stays `en` on a translated article. The `lang` attribute is on `<main>`.
- A translated title can stay in English, so the title does not prove the language. The article text does.
- The language buttons keep the accessible names `English` and `繁體中文` in both languages. The name of the group around them changes.
