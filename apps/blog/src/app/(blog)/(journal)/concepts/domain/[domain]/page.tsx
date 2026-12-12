import { notFound } from "next/navigation";
import { DOMAIN_META } from "@/app/(blog)/articles/domain-meta";
import { ConceptMap } from "@/components/editorial/hubs/concepts";
import { getJournalConcepts } from "@/lib/editorial/loader";
import { conceptDomainHref } from "@/lib/editorial/model";
import { journalMetadata } from "../../../metadata";

interface DomainPageProps {
  params: Promise<{ domain: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getJournalConcepts()).map(({ domain }) => ({ domain }));
}

async function getGroup(params: DomainPageProps["params"]) {
  const { domain } = await params;
  const group = (await getJournalConcepts()).find(
    (entry) => entry.domain === domain
  );
  if (!group) {
    notFound();
  }
  return group;
}

export async function generateMetadata({ params }: DomainPageProps) {
  const { domain } = await getGroup(params);
  const label =
    domain === "uncategorized" ? "Uncategorized" : DOMAIN_META[domain].label;
  return journalMetadata(
    conceptDomainHref(domain),
    `${label} Concept Map`,
    `Browse ${label} concepts and their connections in the Howardism wiki.`
  );
}

export default async function ConceptDomainPage({ params }: DomainPageProps) {
  return <ConceptMap group={await getGroup(params)} />;
}
