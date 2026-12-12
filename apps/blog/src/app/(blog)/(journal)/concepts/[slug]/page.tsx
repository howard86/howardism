import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Concept } from "@/components/editorial/hubs";
import { concepts } from "@/lib/editorial/concepts";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return concepts.map(({ id }) => ({ slug: id }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = concepts.find(({ id }) => id === slug);
  if (!entry) {
    notFound();
  }
  return {
    title: entry.title.en,
    description: entry.definition.en,
    alternates: { canonical: `/concepts/${slug}` },
  };
}

export default async function ConceptPage({ params }: PageProps) {
  const { slug } = await params;
  const entry = concepts.find(({ id }) => id === slug);
  if (!entry) {
    notFound();
  }
  return <Concept slug={slug} />;
}
