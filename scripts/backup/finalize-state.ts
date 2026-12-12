import { Database } from "bun:sqlite";
import { join } from "node:path";
import { file, SHA256, write } from "bun";

const [, , destination] = process.argv;
if (!destination) {
  throw new Error("Expected the staged local-state directory");
}

const databases = [".translate-glossary.db", ".translate-tracking.db"];
for (const name of databases) {
  const path = join(destination, name);
  if (!file(path).size) {
    throw new Error(`Missing or empty SQLite export: ${path}`);
  }
  const database = new Database(path, { create: false });
  try {
    database.exec("PRAGMA locking_mode = EXCLUSIVE");
    const mode = database
      .query<{ journal_mode: string }, []>("PRAGMA journal_mode = DELETE")
      .get();
    const check = database
      .query<{ quick_check: string }, []>("PRAGMA quick_check")
      .all();
    if (
      mode?.journal_mode !== "delete" ||
      check.length !== 1 ||
      check[0]?.quick_check !== "ok"
    ) {
      throw new Error(`Could not prepare a standalone SQLite export: ${path}`);
    }
  } finally {
    database.close();
  }
}

const glossary = ".translate-glossary.json";
const names = (await file(join(destination, glossary)).exists())
  ? [...databases, glossary]
  : databases;
const inventory = await Promise.all(
  names.map(async (name) => {
    const bytes = await file(join(destination, name)).arrayBuffer();
    return {
      name,
      bytes: bytes.byteLength,
      sha256: SHA256.hash(bytes, "hex"),
    };
  })
);
await write(
  join(destination, "inventory.json"),
  `${JSON.stringify(inventory, null, 2)}\n`
);
