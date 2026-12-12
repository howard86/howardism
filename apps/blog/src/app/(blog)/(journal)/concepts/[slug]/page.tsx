import { notFound } from "next/navigation";

import { Concept } from "@/components/editorial/hubs";
import { concepts } from "@/lib/editorial/dataset";

import { journalMetadata } from "../../journal-metadata";

interface ConceptPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return concepts.map(({ id }) => ({ slug: id }));
}

export async function generateMetadata({ params }: ConceptPageProps) {
  const { slug } = await params;
  const concept = concepts.find(({ id }) => id === slug) ?? notFound();
  return journalMetadata(
    concept.title.en,
    `/concepts/${slug}`,
    concept.definition.en
  );
}

export default async function ConceptPage({ params }: ConceptPageProps) {
  return <Concept slug={(await params).slug} />;
}
