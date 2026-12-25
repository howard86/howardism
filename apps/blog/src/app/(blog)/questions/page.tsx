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
      header="collection"
      headerChildren={
        <p className="text-muted-foreground mt-3 max-w-[55ch] text-base leading-normal text-pretty sm:text-lg">
          {open} open and {resolved} resolved questions from {concepts.length}{" "}
          concept notes across {domains.size} domains.
        </p>
      }
      plate="questions"
      title="Questions"
      width="wide"
    >
      <QuestionsBacklog />
    </PlatePage>
  );
}
