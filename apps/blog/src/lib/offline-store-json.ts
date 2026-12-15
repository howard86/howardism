import type {
  BundleFields,
  SignedManifest,
} from "@howardism/article-contract/offline";
import { parseBundleFields } from "@howardism/article-contract/offline";

const punctuation = /^[{}[\],:]/u;
const whitespace = /^[ \t\n\r]+/u;
const delimiter = /[ \t\n\r{}[\],:"]/u;

class BundleJson {
  private readonly reader: ReadableStreamDefaultReader<string>;
  private chunk = "";
  private offset = 0;

  constructor(stream: ReadableStream<string>) {
    this.reader = stream.getReader();
  }

  private async refill(): Promise<boolean> {
    if (this.offset < this.chunk.length) {
      return true;
    }
    const { done, value } = await this.reader.read();
    if (done) {
      return false;
    }
    this.chunk = value;
    this.offset = 0;
    return value.length > 0 || this.refill();
  }

  private chunks() {
    return iterate(async () => ({
      done: !(await this.refill()),
      value: this.chunk,
    }));
  }

  private async stringToken() {
    const fragments = ['"'];
    const special = /["\\]/gu;
    let escaped = false;
    this.offset += 1;
    for await (const chunk of this.chunks()) {
      const start = this.offset;
      special.lastIndex = start + Number(escaped);
      escaped = false;
      let match = special.exec(chunk);
      while (match) {
        if (match[0] === '"') {
          this.offset = special.lastIndex;
          fragments.push(chunk.slice(start, this.offset));
          return fragments.join("");
        }
        escaped = special.lastIndex === chunk.length;
        special.lastIndex += 1;
        match = special.exec(chunk);
      }
      this.offset = chunk.length;
      fragments.push(chunk.slice(start));
    }
    throw new Error("Unterminated reader bundle string");
  }

  async token(): Promise<string | undefined> {
    for await (const chunk of this.chunks()) {
      const char = chunk.charAt(this.offset);
      if (char === '"') {
        return this.stringToken();
      }
      if (punctuation.test(char)) {
        this.offset += 1;
        return char;
      }
      const remaining = chunk.slice(this.offset);
      const space = whitespace.exec(remaining);
      if (!space) {
        return this.literalToken();
      }
      this.offset += space[0].length;
    }
  }

  private async literalToken() {
    const fragments: string[] = [];
    for await (const chunk of this.chunks()) {
      const remaining = chunk.slice(this.offset);
      const end = remaining.search(delimiter);
      const fragment = end < 0 ? remaining : remaining.slice(0, end);
      this.offset += fragment.length;
      fragments.push(fragment);
      if (end >= 0) {
        break;
      }
    }
    return fragments.join("");
  }

  async expect(expected: string) {
    if ((await this.token()) !== expected) {
      throw new Error("Invalid reader bundle JSON");
    }
  }

  async value(): Promise<unknown> {
    const first = await this.token();
    if (first === undefined) {
      throw new Error("Incomplete reader bundle JSON");
    }
    const tokens = [first];
    let depth = Number(first === "{" || first === "[");
    const values = iterate(async () => ({
      done: depth === 0,
      value: depth === 0 ? undefined : await this.token(),
    }));
    for await (const token of values) {
      if (token === undefined) {
        throw new Error("Incomplete reader bundle JSON");
      }
      tokens.push(token);
      depth += Number(token === "{" || token === "[");
      depth -= Number(token === "}" || token === "]");
    }
    return JSON.parse(tokens.join(" "));
  }

  async entries(visit: (key: string) => Promise<void>) {
    await this.expect("{");
    const seen = new Set<string>();
    let delimiterToken = "{";
    const visitEntry = async () => {
      const key = await this.token();
      if (key === "}" && delimiterToken === "{") {
        return false;
      }
      if (!key?.startsWith('"')) {
        throw new Error("Invalid reader bundle object key");
      }
      const name: string = JSON.parse(key);
      if (seen.has(name)) {
        throw new Error("Duplicate reader bundle object key");
      }
      seen.add(name);
      await this.expect(":");
      await visit(name);
      delimiterToken = (await this.token()) ?? "";
      if (delimiterToken !== "}" && delimiterToken !== ",") {
        throw new Error("Invalid reader bundle object separator");
      }
      return delimiterToken === ",";
    };
    await Array.fromAsync(
      iterate(async () => ({ done: !(await visitEntry()), value: undefined }))
    );
  }

  async close() {
    await this.reader.cancel();
  }
}

function iterate<Value>(next: () => Promise<{ done: boolean; value: Value }>) {
  return {
    [Symbol.asyncIterator]() {
      return { next };
    },
  };
}

export async function readBundle(
  blob: Blob,
  readManifests: (manifests: SignedManifest[]) => Promise<void>,
  readObject: (hash: string, base64: string) => Promise<void>
): Promise<BundleFields> {
  const json = new BundleJson(
    blob
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
      .pipeThrough(new TextDecoderStream("utf-8", { fatal: true }))
  );
  const values: Record<string, unknown> = {};
  let version: unknown;
  let manifestsSeen = false;
  let objectsSeen = false;
  try {
    await json.entries(async (key) => {
      switch (key) {
        case "manifests": {
          const manifests = await json.value();
          if (!Array.isArray(manifests) || manifests.length === 0) {
            throw new Error("Invalid reader bundle manifests");
          }
          manifestsSeen = true;
          await readManifests(manifests);
          break;
        }
        case "objects":
          objectsSeen = true;
          await json.entries(async (hash) => {
            const raw = await json.token();
            if (!raw?.startsWith('"')) {
              throw new Error("Invalid reader bundle object");
            }
            const value: string = JSON.parse(raw);
            await readObject(hash, value);
          });
          break;
        case "version":
          version = await json.value();
          if (version !== 1 && version !== 2) {
            throw new Error("Unsupported reader bundle version");
          }
          break;
        case "app":
        case "createdAt":
        case "history":
        case "progress":
        case "saved":
        case "slugs":
          values[key] = await json.value();
          break;
        default:
          throw new Error("Unknown reader bundle field");
      }
    });
    if (
      version === undefined ||
      !(manifestsSeen && objectsSeen) ||
      (await json.token()) !== undefined
    ) {
      throw new Error("Invalid reader bundle");
    }
    return parseBundleFields(version, values);
  } finally {
    await json.close().catch(() => undefined);
  }
}

export function writeBundle(
  fields: BundleFields,
  manifests: SignedManifest[],
  objects: Iterable<Promise<[string, string]>>,
  app = "howardism"
): Promise<Blob> {
  async function* chunks() {
    const jsonFields = [
      `"version":2`,
      `"createdAt":${JSON.stringify(new Date().toISOString())}`,
      `"app":${JSON.stringify(app)}`,
    ];
    for (const key of ["history", "saved", "progress", "slugs"] as const) {
      const value = fields[key];
      if (value !== undefined) {
        jsonFields.push(`${JSON.stringify(key)}:${JSON.stringify(value)}`);
      }
    }
    jsonFields.push(`"manifests":${JSON.stringify(manifests)}`);
    yield `{${jsonFields.join(",")},"objects":{`;
    let separator = "";
    for await (const [hash, base64] of objects) {
      yield `${separator}"${hash}":"${base64}"`;
      separator = ",";
    }
    yield "}}";
  }
  const iterator = chunks();
  const encoder = new TextEncoder();
  const json = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async cancel() {
      await iterator.return(undefined);
    },
    async pull(controller) {
      const { done, value } = await iterator.next();
      if (done) {
        controller.close();
      } else {
        controller.enqueue(encoder.encode(value));
      }
    },
  });
  const gzip = json.pipeThrough(new CompressionStream("gzip"));
  return new Response(gzip, {
    headers: { "Content-Type": "application/gzip" },
  }).blob();
}
