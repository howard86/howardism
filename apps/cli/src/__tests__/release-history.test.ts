import { describe, expect, it } from "bun:test";

import {
  EMPTY_RELEASE_HISTORY,
  parseReleaseHistory,
} from "@howardism/article-contract/manifests/release-history";
import type { Snapshot } from "../content/history";
import { digestArticle, recordRelease, shortHash } from "../content/history";

const article = (
  body: string,
  sources: { title: string; url?: string }[] = [],
  extra = ""
): string =>
  `---\ntitle: T\n${extra}sources:\n${sources
    .map(
      (s) =>
        `  - title: ${JSON.stringify(s.title)}\n    url: ${s.url ?? "https://x.test"}`
    )
    .join("\n")}\n---\n\n${body}`;

const snap = (
  articles: Record<string, string>,
  resolved: Record<string, string[]> = {}
): Snapshot => ({
  articles: Object.fromEntries(
    Object.entries(articles).map(([k, v]) => [k, digestArticle(v)])
  ),
  resolved,
});

describe("body hash", () => {
  const base = article("Hello [a](https://a.test) world.\n");
  it("ignores frontmatter, hero export, generated Sources, link targets, whitespace", () => {
    const h = digestArticle(base).hash;
    expect(
      digestArticle(
        article("Hello [a](https://a.test) world.\n", [], "domain: x\n")
      ).hash
    ).toBe(h);
    expect(
      digestArticle(
        article(
          "export { default as heroImage } from './h.webp'\n\nHello [a](https://a.test) world.\n"
        )
      ).hash
    ).toBe(h);
    expect(
      digestArticle(
        article(
          "## Sources\n\n- [S](https://s.test)\n\nHello [a](https://a.test) world.\n"
        )
      ).hash
    ).toBe(h);
    expect(
      digestArticle(article("Hello [a](https://other.test/x) world.\n")).hash
    ).toBe(h);
    expect(
      digestArticle(article("Hello   [a](https://a.test)\n\n\nworld.")).hash
    ).toBe(h);
    expect(digestArticle(article("Hello [[slug-a|a]] world.\n")).hash).toBe(h);
  });
  it("counts real edits and a later author Sources section", () => {
    const h = digestArticle(base).hash;
    expect(
      digestArticle(article("Hello there [a](https://a.test) world.\n")).hash
    ).not.toBe(h);
    expect(
      digestArticle(
        article("Hello [a](https://a.test) world.\n\n## Sources\n\n- mine\n")
      ).hash
    ).not.toBe(h);
  });
});

describe("recordRelease", () => {
  it("tracks new, revised, deleted, sourcesGained", () => {
    const r1 = recordRelease(
      EMPTY_RELEASE_HISTORY,
      snap({ a: article("one", [{ title: "S1" }]), b: article("two") }),
      "2026-01-01"
    );
    expect(r1.release?.no).toBe(1);
    expect(r1.release?.new).toEqual(["a", "b"]);
    expect(r1.release?.sourcesGained).toEqual({ a: ["S1"] });
    const r2 = recordRelease(
      r1.history,
      snap({
        a: article("one changed", [{ title: "S1" }, { title: "S2" }]),
        b: article("two", [{ title: "Only sources" }]),
        c: article("three"),
      }),
      "2026-01-02"
    );
    expect(r2.release).toMatchObject({
      no: 2,
      new: ["c"],
      revised: ["a"],
      sourcesGained: { a: ["S2"] },
    });
    expect(r2.history.base).toEqual(r1.history.head);
    expect(r2.history.notes.a).toStrictEqual({
      first: "2026-01-01",
      revisions: ["2026-01-02"],
    });
    expect(r2.history.notes.b).toEqual({ first: "2026-01-01", revisions: [] });
    const r3 = recordRelease(
      r2.history,
      snap({
        a: article("one changed", [{ title: "S1" }, { title: "S2" }]),
        d: article("four"),
      }),
      "2026-01-03"
    );
    expect(r3.history.notes.b).toBeUndefined();
    expect(r3.history.head.bodies.b).toBeUndefined();
  });

  it("reads legacy note dates and omits the duplicate on the next release", () => {
    const first = recordRelease(
      EMPTY_RELEASE_HISTORY,
      snap({ a: article("one") }),
      "2026-01-01"
    );
    const second = recordRelease(
      first.history,
      snap({ a: article("two") }),
      "2026-01-02"
    );
    const legacyNote = {
      first: "2026-01-01",
      revised: "2026-01-02",
      revisions: ["2026-01-02"],
    };
    const legacy = parseReleaseHistory({
      ...second.history,
      notes: { a: legacyNote },
    });
    expect(legacy.notes.a).toStrictEqual(legacyNote);

    const next = recordRelease(
      legacy,
      snap({ a: article("three") }),
      "2026-01-03"
    );
    expect(next.history.notes.a).toStrictEqual({
      first: "2026-01-01",
      revisions: ["2026-01-02", "2026-01-03"],
    });
    expect(next.history.releases.map((release) => release.revised)).toEqual([
      [],
      ["a"],
      ["a"],
    ]);
  });

  it("diffs resolved questions by text", () => {
    const s = snap({ a: article("x") }, { a: ["Q1"] });
    const r1 = recordRelease(EMPTY_RELEASE_HISTORY, s, "2026-01-01");
    expect(r1.release?.resolved).toEqual([{ slug: "a", text: "Q1" }]);
    const r2 = recordRelease(
      r1.history,
      snap({ a: article("x") }, { a: ["Q1", "Q2"] }),
      "2026-01-02"
    );
    expect(r2.release?.resolved).toEqual([{ slug: "a", text: "Q2" }]);
    expect(r2.history.head.resolved.a).toContain(shortHash("Q2"));
  });

  it("re-records the same date against base, keeping no", () => {
    const r1 = recordRelease(
      EMPTY_RELEASE_HISTORY,
      snap({ a: article("x") }),
      "2026-01-01"
    );
    const r2 = recordRelease(
      r1.history,
      snap({ a: article("x"), b: article("y") }),
      "2026-01-02"
    );
    const r3 = recordRelease(
      r2.history,
      snap({ a: article("x"), b: article("y"), c: article("z") }),
      "2026-01-02"
    );
    expect(r3.history.releases).toHaveLength(2);
    expect(r3.release).toMatchObject({ no: 2, new: ["b", "c"] });
    expect(r3.history.base).toEqual(r1.history.head);
  });

  it("rejects re-recording the first issue after reverting to an empty corpus", () => {
    const date = "2026-01-01";
    const first = recordRelease(
      EMPTY_RELEASE_HISTORY,
      snap({ a: article("x") }),
      date
    );
    const recorded = structuredClone(first.history);

    expect(() => recordRelease(first.history, snap({}), date)).toThrow(
      "Re-recording issue 1 (2026-01-01) found no changes against its baseline. " +
        "For unpublished work, restore the pre-recording state of data/release-history.json. " +
        "For a published issue, preserve its history and record corrections in a separate issue on a later date."
    );
    expect(first.history).toEqual(recorded);
  });

  it("rejects re-recording a later issue after reverting to its baseline", () => {
    const baseline = snap({ a: article("x") });
    const first = recordRelease(EMPTY_RELEASE_HISTORY, baseline, "2026-01-01");
    const date = "2026-01-02";
    const second = recordRelease(
      first.history,
      snap({ a: article("edited"), b: article("new") }, { a: ["Q1"] }),
      date
    );
    const recorded = structuredClone(second.history);

    expect(() => recordRelease(second.history, baseline, date)).toThrow(
      "Re-recording issue 2 (2026-01-02) found no changes against its baseline."
    );
    expect(second.history).toEqual(recorded);
  });

  it("skips when nothing changed on a different date", () => {
    const s = snap({ a: article("x") });
    const r1 = recordRelease(EMPTY_RELEASE_HISTORY, s, "2026-01-01");
    const r2 = recordRelease(r1.history, s, "2026-01-02");
    expect(r2.changed).toBe(false);
    expect(r2.history).toBe(r1.history);
  });
});
