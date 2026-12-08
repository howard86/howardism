import { DOMAIN_META } from "./articles/domain-meta";
import { IndexRow } from "./articles/index-row";
import type {
  ArticleDomain,
  ArticleEntity,
  NoteActivity,
  WikiSource,
} from "./articles/service";
import { DomainSparkline } from "./domain-sparkline";

export interface IssueSource {
  kind: string;
  title: string;
  /** Notes of this domain the source touched in the latest release. */
  touched: number;
  url?: string;
}

interface DomainPlateProps {
  /** Per-slug revision date + New flag, from the release history. */
  activity?: Record<string, NoteActivity>;
  articles: ArticleEntity[];
  bars: number[];
  count: number;
  domain: ArticleDomain;
  index: number;
  /** Replaces `leadSource` with the latest release's top source for this domain. */
  issueSource?: IssueSource;
  leadSource: WikiSource | undefined;
}

const VISIBLE_NOTES = 4;

/**
 * One home-page domain plate: a giant count numeral + activity sparkline, the
 * domain's freshest notes, and the source most cited within the domain.
 */
export function DomainPlate({
  domain,
  articles,
  count,
  bars,
  leadSource,
  issueSource,
  activity,
  index,
}: DomainPlateProps) {
  const meta = DOMAIN_META[domain];
  const notes = articles.slice(0, VISIBLE_NOTES);
  const banded = index % 2 === 1;
  const plateNo = String(index + 1).padStart(2, "0");

  return (
    <section
      className="border-border px-gutter border-b py-9"
      style={banded ? { background: "var(--card)" } : undefined}
    >
      <div className="grid grid-cols-1 items-start gap-x-11 gap-y-8 md:grid-cols-[160px_1fr] lg:grid-cols-[180px_1fr_320px]">
        {/* marker */}
        <div>
          <div
            className="font-mono text-[10.5px] font-medium tracking-[0.22em] uppercase"
            style={{ color: meta.color }}
          >
            Plate · {plateNo}
          </div>
          <div
            className="font-display mt-2 text-[96px] leading-[0.86] font-light tracking-[-0.045em]"
            style={{ color: meta.color }}
          >
            {count}
          </div>
          <div className="text-foreground-subtle mt-1 font-mono text-[10.5px] tracking-[0.14em] uppercase">
            filed under {meta.label.toLowerCase()}
          </div>
          <div className="mt-3.5 flex flex-col gap-1.5">
            <DomainSparkline bars={bars} color={meta.color} />
            <div className="text-foreground-subtle font-mono text-[9.5px] tracking-[0.14em] uppercase">
              Activity · 8 wks
            </div>
          </div>
        </div>

        {/* body */}
        <div>
          <h2 className="font-display text-foreground m-0 text-[clamp(30px,4vw,40px)] leading-[1.04] font-normal tracking-[-0.022em]">
            {meta.label},{" "}
            <em className="font-light italic" style={{ color: meta.color }}>
              in order.
            </em>
          </h2>
          <p className="font-body text-muted-foreground mt-1.5 max-w-[580px] text-[16px] leading-[1.5]">
            {meta.blurb}
          </p>

          <ol className="m-0 mt-5 list-none p-0">
            {notes.map((article, i) => (
              <IndexRow
                accent={meta.color}
                article={article}
                density="compact"
                first={i === 0}
                isNew={activity?.[article.slug]?.isNew}
                key={article.slug}
                ordinal={i + 1}
                revisedDate={activity?.[article.slug]?.revisedDate}
                showChips={false}
                showDomain={false}
              />
            ))}
            <li className="border-border border-t py-2.5">
              <a
                className="border-b border-current pb-0.5 font-mono text-[11px] tracking-[0.18em] uppercase"
                href={`/articles/domain/${domain}`}
                style={{ color: meta.color }}
              >
                All {count} notes in {meta.label.toLowerCase()} →
              </a>
            </li>
          </ol>
        </div>

        {/* source aside */}
        {issueSource ? (
          <aside
            className="pt-1 pl-5 md:col-start-2 lg:col-start-auto"
            style={{ borderLeft: `2px solid ${meta.color}` }}
          >
            <div className="text-foreground-subtle font-mono text-[10px] tracking-[0.18em] uppercase">
              Sourced from · {issueSource.kind} · this issue
            </div>
            <div className="font-display text-foreground mt-1.5 text-[18px] leading-[1.25] font-medium tracking-[-0.01em]">
              {issueSource.url ? (
                <a
                  className="hover:text-brand no-underline transition-colors"
                  href={issueSource.url}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {issueSource.title}
                </a>
              ) : (
                issueSource.title
              )}
            </div>
            <div
              className="mt-3.5 font-mono text-[10px] tracking-[0.16em] uppercase"
              style={{ color: meta.color }}
            >
              ● {issueSource.touched}{" "}
              {issueSource.touched === 1 ? "note" : "notes"} touched here
            </div>
          </aside>
        ) : null}
        {!issueSource && leadSource ? (
          <aside
            className="pt-1 pl-5 md:col-start-2 lg:col-start-auto"
            style={{ borderLeft: `2px solid ${meta.color}` }}
          >
            <div className="text-foreground-subtle font-mono text-[10px] tracking-[0.18em] uppercase">
              Sourced from · {leadSource.kind}
            </div>
            <div className="font-display text-foreground mt-1.5 text-[18px] leading-[1.25] font-medium tracking-[-0.01em]">
              {leadSource.url ? (
                <a
                  className="hover:text-brand no-underline transition-colors"
                  href={leadSource.url}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {leadSource.title}
                </a>
              ) : (
                leadSource.title
              )}
            </div>
            {leadSource.author || leadSource.published ? (
              <div className="font-body text-foreground-subtle mt-1 text-[13.5px] italic">
                {[leadSource.author, leadSource.published]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            ) : null}
            <div
              className="mt-3.5 font-mono text-[10px] tracking-[0.16em] uppercase"
              style={{ color: meta.color }}
            >
              ● {leadSource.citedBy.length}{" "}
              {leadSource.citedBy.length === 1 ? "ref" : "refs"} in wiki
            </div>
          </aside>
        ) : null}
      </div>
    </section>
  );
}
