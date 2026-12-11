# Wiki authoring

From this package, run `WIKI_PATH=/absolute/vault/wiki CONTENT_ROOT=/absolute/authoring bun run wiki:refresh`. The image engine uses local Codex credentials. `MAX_IMAGES` caps image generation. Review visibility proposals before applying them. Publication and rollback are covered in `docs/r2-migration/README.md` at the repository root.

The `wiki:refresh` and `wiki:images` commands require write access and reject `DRY_RUN=1`.
