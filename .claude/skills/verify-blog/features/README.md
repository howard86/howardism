# Blog feature map

| Feature                                               | Journeys                            | Writes saved state |
| ----------------------------------------------------- | ----------------------------------- | ------------------ |
| [Article reading and preferences](article-reading.md) | `article-list`, `preferences`       | `preferences`      |
| [Search and find](search-and-find.md)                 | `search`, `find`                    | none               |
| [Language switch](language-switch.md)                 | `language`, `journal-language`      | `journal-language` |
| [Shelf and offline](shelf-and-offline.md)             | `shelf`, and `bun run test:offline` | `shelf`            |
| [Questions and archive](questions-and-archive.md)     | `questions`, `archive`              | none               |

The map does not cover the compare page, the feeds or the `/concepts`, `/paths` and `/reading-list` pages.

## Conventions

- Journeys start from `/articles/` unless the feature file names another page. They act on the first article in the list, so they do not depend on one slug.
- The default build holds the 16-article public sample. A feature file names each journey that the sample cannot satisfy.
- `article-list` uses a 390 px viewport. The other journeys use 1280 px.
- When a journey cannot run, report the command and the missing precondition. Do not count another journey as its proof.

## Shape of a feature file

Each file has an H1, one paragraph and four H2s in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with drive` and `Gotchas`.
