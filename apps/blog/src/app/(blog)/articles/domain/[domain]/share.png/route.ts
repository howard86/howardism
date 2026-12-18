import { notFound } from "next/navigation";
import { renderCard } from "@/lib/og/card";
import { DOMAIN_META, DOMAIN_ORDER, resolveDomain } from "../../../domain-meta";

export const dynamic = "error";
export const dynamicParams = false;

export function generateStaticParams() {
  return DOMAIN_ORDER.map((domain) => ({ domain }));
}

export async function GET(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ domain: string }>;
  }
) {
  const domain = resolveDomain((await params).domain);
  if (!domain) {
    notFound();
  }
  return renderCard({ kind: "Domain", title: DOMAIN_META[domain].label });
}
