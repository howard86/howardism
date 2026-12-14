"use client";

import { offlineKeys } from "@/lib/offline-keys";

import { useEditionManifest } from "./edition-manifest";

const DOWNLOAD_CLASS =
  "border-border text-foreground-subtle hover:border-brand hover:text-brand inline-flex items-center rounded-full border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors";

export function ArchiveDownload({
  no,
  full = false,
  local = false,
  base = process.env.NEXT_PUBLIC_OFFLINE_BUNDLES,
}: {
  no: number;
  full?: boolean;
  local?: boolean;
  base?: string;
}) {
  const enabled = Object.keys(offlineKeys).length > 0;
  const available = useEditionManifest(Boolean(base) && enabled);
  if (!enabled) {
    return null;
  }
  const links = full
    ? [["howardism-full.howardism", "Download full archive"]]
    : [
        [`issue-${no}.howardism`, `Download issue ${no}`],
        [`howardism-${no}-markdown.zip`, `Markdown ZIP · Issue ${no}`],
      ];
  const downloads = available?.releases.find(
    (entry) => entry.no === no
  )?.downloads;
  return links.map(([name, title]) => {
    const url = downloads?.find((file) => file.name === name)?.url;
    const href = base
      ? url?.startsWith(`${base}/`) && url.endsWith(`/${name}`) && url
      : local && `/offline/${name}`;
    if (!href) {
      return null;
    }
    return (
      <a className={DOWNLOAD_CLASS} download href={href} key={name}>
        {title}{" "}
        <span aria-hidden="true" className="ml-1.5">
          ↓
        </span>
      </a>
    );
  });
}
