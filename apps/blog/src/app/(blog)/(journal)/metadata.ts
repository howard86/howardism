import type { Metadata } from "next";
import { env } from "@/config/env";
import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";

export function journalMetadata(
  path: string,
  title: string,
  description: string
): Metadata {
  const url = new URL(path, env.NEXT_PUBLIC_DOMAIN_NAME).href;
  return {
    title,
    description,
    alternates: { canonical: url, types: feedAlternates },
    openGraph: { ...baseOpenGraph, url, title, description },
    twitter: { ...baseTwitter, title, description },
  };
}
