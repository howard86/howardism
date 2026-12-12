import type { Metadata } from "next";

import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";

export function journalMetadata(
  title: string,
  path: string,
  description: string
): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path, types: feedAlternates },
    openGraph: { ...baseOpenGraph, title, description, url: path },
    twitter: { ...baseTwitter, title, description },
  };
}
