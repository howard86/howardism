import "server-only";

import type { HeroVariantWidth } from "@howardism/article-contract/hero";
import type { StaticImageData } from "next/image";

/** Older releases have only the original WebP. */
export function importHeroVariant(
  slug: string,
  width: HeroVariantWidth
): Promise<StaticImageData | null> {
  return import(`@/content/assets/${slug}-${width}.webp`).then(
    (mod: { default: StaticImageData }) => mod.default,
    () => null
  );
}
