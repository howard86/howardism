import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EssayReading } from "@/components/editorial/hubs/reading";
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
  return <EssayReading essay={entry} />;
}
