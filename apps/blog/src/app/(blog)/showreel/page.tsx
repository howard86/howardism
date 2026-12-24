import { Book3D, Bookshelf } from "@/components/book3d/book3d";
import { InternalLink } from "@/components/internal-link";

import { PlatePage } from "../_shell/plate-page";
import { DOMAIN_META, DOMAIN_ORDER } from "../articles/domain-meta";
import { getDomainCounts } from "../articles/service";
import { buildPageMetadata } from "../shared-metadata";

export const dynamic = "error";

/** The count as a captioned phrase: "1 note", "2 notes". */
function noteCount(count: number): string {
  return `${count} ${count === 1 ? "note" : "notes"}`;
}

export const metadata = buildPageMetadata({
  path: "/showreel",
  title: "Showreel",
  description:
    "A thirty-second film about Howardism: its knowledge domains, numbered issues and the reading shelf.",
});

export default async function ShowreelPage() {
  const counts = await getDomainCounts();
  return (
    <PlatePage
      eyebrowEnd="Masthead · Showreel"
      headerChildren={
        <p className="font-body text-muted-foreground mt-6 max-w-[680px] text-[clamp(16px,2.2vw,18px)] leading-[1.55]">
          A short film about what this site is: notes sorted into domains,
          released in numbered issues, and kept on a shelf you can read offline.
        </p>
      }
      plate="home"
      title="Howardism,"
      titleAccent="in thirty seconds."
      width="wide"
    >
      <figure className="mt-2">
        <video
          aria-describedby="showreel-summary"
          aria-label="Howardism showreel"
          className="border-border aspect-video h-auto w-full rounded-lg border bg-black"
          controls
          height={1080}
          playsInline
          poster="/showreel/poster.jpg"
          preload="none"
          width={1920}
        >
          <source src="/showreel/howardism-showreel.mp4" type="video/mp4" />
          <track
            kind="captions"
            label="English"
            src="/showreel/captions.vtt"
            srcLang="en"
          />
          <a href="/showreel/howardism-showreel.mp4">
            Download the showreel (MP4)
          </a>
        </video>
        <figcaption
          className="text-muted-foreground mt-3 max-w-[65ch] text-sm leading-relaxed"
          id="showreel-summary"
        >
          Thirty seconds, with music and sound effects and no speech. Books
          stand for the site&apos;s knowledge domains and issues; one is pulled
          from the shelf, opened and saved for offline reading.
        </figcaption>
      </figure>
      <section aria-labelledby="showreel-domains" className="mt-12">
        <h2
          className="font-display text-foreground text-2xl font-medium"
          id="showreel-domains"
        >
          The books are real
        </h2>
        <p className="text-muted-foreground mt-2 mb-6 max-w-[65ch] text-base leading-relaxed">
          Each domain of the wiki is a volume, thicker where more notes are
          filed. Pick one up.
        </p>
        <Bookshelf label="Knowledge domains">
          {DOMAIN_ORDER.filter((domain) => counts[domain] > 0).map((domain) => (
            <Book3D
              accent={DOMAIN_META[domain].color}
              href={`/articles/domain/${domain}`}
              key={domain}
              label={noteCount(counts[domain])}
              size={counts[domain]}
              title={DOMAIN_META[domain].label}
            />
          ))}
        </Bookshelf>
      </section>
      <nav
        aria-label="Where to go next"
        className="text-foreground mt-10 flex flex-wrap gap-x-6 text-sm font-medium underline-offset-4"
      >
        <InternalLink className="py-3 underline" href="/articles">
          Browse all articles →
        </InternalLink>
        <InternalLink className="py-3 underline" href="/archive">
          Release archive →
        </InternalLink>
        <InternalLink className="py-3 underline" href="/shelf">
          Your shelf →
        </InternalLink>
      </nav>
    </PlatePage>
  );
}
