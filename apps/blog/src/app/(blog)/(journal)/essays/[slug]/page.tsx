import { notFound } from "next/navigation";

import { EssayReader } from "@/components/editorial/reader";
import { CitationTools } from "@/components/editorial/utilities/citation-tools";
import { EssayActions } from "@/components/editorial/utilities/essay-actions";
import { essays } from "@/lib/editorial/dataset";

import { journalMetadata } from "../../journal-metadata";

interface EssayPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return essays.map(({ id }) => ({ slug: id }));
}

export async function generateMetadata({ params }: EssayPageProps) {
  const { slug } = await params;
  const essay = essays.find(({ id }) => id === slug) ?? notFound();
  return journalMetadata(essay.title.en, `/essays/${slug}`, essay.thesis.en);
}

export default async function EssayPage({ params }: EssayPageProps) {
  const { slug } = await params;
  return (
    <EssayReader
      actions={<EssayActions slug={slug} />}
      slug={slug}
      tools={<CitationTools slug={slug} />}
    />
  );
}
