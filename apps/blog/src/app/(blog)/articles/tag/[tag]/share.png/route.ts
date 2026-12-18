import { notFound } from "next/navigation";
import { renderCard } from "@/lib/og/card";
import { resolveTagSection, TAG_SECTIONS } from "../../../tag-sections";

export const dynamic = "error";
export const dynamicParams = false;

export function generateStaticParams() {
  return TAG_SECTIONS.map(({ slug }) => ({ tag: slug }));
}

export async function GET(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ tag: string }>;
  }
) {
  const section = resolveTagSection((await params).tag);
  if (!section) {
    notFound();
  }
  return renderCard({ kind: "Section", title: section.metaTitle });
}
