import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EssayReader } from "@/components/editorial/reader";
import { projectEssayReader } from "@/components/editorial/reader/data";
import { CitationTools } from "@/components/editorial/utilities/citation-tools";
import { EssayActions } from "@/components/editorial/utilities/essay-actions";
import { essays } from "@/lib/editorial/essays";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return essays.map(({ id }) => ({ slug: id }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = essays.find(({ id }) => id === slug);
  if (!entry) {
    notFound();
  }
  return {
    title: entry.title.en,
    description: entry.thesis.en,
    alternates: { canonical: `/essays/${slug}` },
  };
}

export default async function EssayPage({ params }: PageProps) {
  const { slug } = await params;
  const entry = essays.find(({ id }) => id === slug);
  if (!entry) {
    notFound();
  }
  const { date, version } = entry.revision;
  return (
    <EssayReader
      actions={<EssayActions slug={slug} />}
      data={projectEssayReader(entry)}
      tools={
        <CitationTools
          revision={{ date, version }}
          slug={slug}
          title={entry.title}
        />
      }
    />
  );
}
