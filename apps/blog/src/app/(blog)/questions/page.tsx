import { PlatePage } from "../_shell/plate-page";
import { getOpenQuestions } from "../articles/service";
import { buildPageMetadata } from "../shared-metadata";
import { QuestionsBacklog } from "./questions-backlog";

export const dynamic = "error";

export const metadata = buildPageMetadata({
  path: "/questions",
  title: "Open Questions in the Wiki",
  description:
    "Search unanswered questions from wiki notes, filter by domain or triage, and see where each question came from.",
});

/**
 * The shell only: the headline counts are computed here, but the backlog itself
 * is fetched by {@link QuestionsBacklog} as static JSON. Passing the corpus
 * down as a prop would serialise all 312 concepts twice into every hit — once
 * as rendered HTML, once as the flight payload beside it.
 */
export default function QuestionsPage() {
  const concepts = getOpenQuestions();
  const open = concepts.reduce((sum, c) => sum + c.questions.length, 0);
  const resolved = concepts.reduce((sum, c) => sum + c.resolved.length, 0);
  const domains = new Set(concepts.map((c) => c.domain));

  return (
    <PlatePage
      headerChildren={
        <p className="font-body text-muted-foreground mt-6 max-w-[680px] text-[clamp(16px,2.2vw,18px)] leading-[1.55]">
          The live worklist, harvested from the wiki&apos;s concept notes.
          Search it, narrow it to one domain, or pull out only the questions the
          vault thinks are answerable today — the tally moves with whatever you
          type. Each line links back to the note that raised it.
        </p>
      }
      headerData={[
        ["Open", String(open)],
        ["Resolved", String(resolved)],
        ["Concepts", String(concepts.length)],
        ["Domains", String(domains.size)],
      ]}
      plate="questions"
      title="Open questions,"
      titleAccent="unresolved."
      width="wide"
    >
      <QuestionsBacklog />
    </PlatePage>
  );
}
