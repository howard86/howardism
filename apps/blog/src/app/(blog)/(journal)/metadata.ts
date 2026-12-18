import type { Metadata } from "next";
import { buildPageMetadata } from "../shared-metadata";

export function journalMetadata(
  path: string,
  title: string,
  description: string
): Metadata {
  return buildPageMetadata({ path, title, description });
}
