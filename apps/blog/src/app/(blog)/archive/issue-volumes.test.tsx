import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";

import type { ArticleEntity } from "../articles/service";
import { IssueVolumes, leadDomain } from "./issue-volumes";
import { buildReleaseArchive } from "./release-archive";

afterEach(cleanup);

function article(slug: string, domain?: ArticleEntity["meta"]["domain"]) {
  return {
    dateMs: Date.parse("2026-01-10"),
    meta: {
      date: "2026-01-10",
      description: `About ${slug}`,
      domain,
      imageAlt: "",
      readingTime: 1,
      tag: "Concept",
      title: slug,
    },
    position: 0,
    slug,
    sourceHash: "",
  } satisfies ArticleEntity;
}

const entities = {
  "alpha-1": article("alpha-1", "agent-systems"),
  "alpha-2": article("alpha-2", "agent-systems"),
  "beta-1": article("beta-1", "alignment-and-safety"),
  "gamma-1": article("gamma-1"),
};

describe("leadDomain", () => {
  test("picks the domain with the most articles", () => {
    expect(leadDomain(["beta-1", "alpha-1", "alpha-2"], entities)).toBe(
      "agent-systems"
    );
  });

  test("breaks a tie by DOMAIN_ORDER", () => {
    expect(leadDomain(["alpha-1", "beta-1"], entities)).toBe("agent-systems");
    expect(leadDomain(["beta-1", "alpha-1"], entities)).toBe("agent-systems");
  });

  test("returns undefined when no slug has a domain", () => {
    expect(leadDomain(["gamma-1"], entities)).toBeUndefined();
    expect(leadDomain(["unknown"], entities)).toBeUndefined();
    expect(leadDomain([], entities)).toBeUndefined();
  });
});

describe("IssueVolumes", () => {
  const releases = buildReleaseArchive(
    [
      { date: "2026-01-10", new: [], no: 1, revised: [] },
      {
        date: "2026-02-01",
        new: ["alpha-1", "beta-1"],
        no: 2,
        revised: ["alpha-2"],
      },
    ].map((release) => ({ ...release, resolved: [], sourcesGained: {} })),
    new Set(Object.keys(entities))
  );

  test("renders a shelf named Issues linking to each release", () => {
    const { container } = render(
      <IssueVolumes entities={entities} releases={releases} />
    );

    const shelf = screen.getByRole("list", { name: "Issues" });
    expect(shelf.querySelectorAll("li")).toHaveLength(2);
    expect(
      container.querySelector('h2[id="issue-volumes-heading"]')?.textContent
    ).toBe("Issues on the shelf");
    expect(
      screen.getByRole("link", { name: "Issue 2" }).getAttribute("href")
    ).toBe("#issue-2");
    expect(
      screen.getByRole("link", { name: "Issue 1" }).getAttribute("href")
    ).toBe("#issue-1");
  });

  test("colours a volume by its new articles and sizes it against the largest issue", () => {
    const mixed = buildReleaseArchive(
      [
        { date: "2026-01-10", new: [], no: 1, revised: [] },
        { date: "2026-01-20", new: [], no: 2, revised: ["beta-1"] },
        {
          date: "2026-02-01",
          new: ["beta-1"],
          no: 3,
          revised: ["alpha-1", "alpha-2"],
        },
      ].map((release) => ({ ...release, resolved: [], sourcesGained: {} })),
      new Set(Object.keys(entities))
    );
    render(<IssueVolumes entities={entities} releases={mixed} />);

    const volume = (name: string) => screen.getByRole("link", { name });
    // Two revised agent-systems notes do not outvote the one new note.
    expect(volume("Issue 3").style.getPropertyValue("--bk-c")).toBe(
      "var(--domain-alignment-and-safety)"
    );
    // No new notes: the revised ones decide.
    expect(volume("Issue 2").style.getPropertyValue("--bk-c")).toBe(
      "var(--domain-alignment-and-safety)"
    );
    expect(volume("Issue 1").style.getPropertyValue("--bk-c")).toBe(
      "var(--brand)"
    );
    expect(volume("Issue 3").style.getPropertyValue("--bk-t")).toBe("60px");
    expect(volume("Issue 1").style.getPropertyValue("--bk-t")).toBe("18px");
  });

  test("renders nothing for an empty archive", () => {
    const { container } = render(<IssueVolumes entities={{}} releases={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
