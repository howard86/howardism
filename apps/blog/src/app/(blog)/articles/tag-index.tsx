import { SubjectChip } from "@/components/howardism/subject-chip";

import type { TagIndexEntry } from "./service";

interface TagIndexProps {
  tags: TagIndexEntry[];
}

/**
 * "By subject" plate — every free-form subject tag across the wiki as a
 * clickable chip, most-referenced first. Multi-article tags open their tag
 * page; a tag carried by a single article jumps straight to that article.
 */
export function TagIndex({ tags }: TagIndexProps) {
  if (tags.length === 0) {
    return null;
  }

  const multi = tags.filter((entry) => entry.count > 1);
  const singles = tags.filter((entry) => entry.count === 1);

  return (
    <section className="border-border px-gutter border-b py-10" id="subjects">
      <div className="grid grid-cols-1 gap-x-11 gap-y-7 lg:grid-cols-[180px_1fr]">
        <div>
          <div className="text-brand font-mono text-xs font-medium tracking-[0.08em] uppercase">
            Plate · #
          </div>
          <div className="font-display text-brand mt-2 text-[56px] leading-[0.86] font-light tracking-[-0.045em] lg:text-[96px]">
            {tags.length}
          </div>
          <div className="text-foreground-subtle mt-1 font-mono text-xs tracking-[0.08em] uppercase">
            subjects
          </div>
          <p className="font-body text-muted-foreground mt-4 hidden max-w-[200px] text-[14px] leading-[1.5] lg:block">
            Free-form subjects across the wiki, most-referenced first.
          </p>
        </div>

        <div>
          <h2 className="font-display text-foreground m-0 text-[clamp(30px,4vw,40px)] leading-[1.04] font-normal tracking-[-0.022em]">
            By subject,{" "}
            <em className="text-brand font-light italic">most cited.</em>
          </h2>
          <div className="mt-6 flex flex-wrap">
            {multi.map(({ tag, href }) => (
              <SubjectChip href={href} key={tag} tag={tag} />
            ))}
          </div>
          {singles.length > 0 && (
            <details className="mt-4">
              <summary className="font-interface text-muted-foreground hover:text-brand min-h-11 cursor-pointer py-3 text-sm font-medium">
                +{singles.length} one-off subjects
              </summary>
              <div className="mt-4 flex flex-wrap">
                {singles.map(({ tag, href }) => (
                  <SubjectChip href={href} key={tag} tag={tag} />
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </section>
  );
}
