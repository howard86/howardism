"use client";

import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { useSyncExternalStore } from "react";
import { offlineKeys } from "@/lib/offline-keys";

const DOWNLOAD_CLASS =
  "border-border text-foreground-subtle hover:border-brand hover:text-brand inline-flex items-center rounded-full border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors";

const listeners = new Set<() => void>();
let edition: EditionManifest | null = null;
let requested = false;
const emptySnapshot = () => null;
const getEdition = () => edition;
const inactive = () => () => undefined;

async function loadEdition() {
  const response = await fetch("/edition.json", { cache: "no-cache" });
  if (response.ok) {
    edition = EditionManifestSchema.parse(await response.json());
    for (const listener of listeners) {
      listener();
    }
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!requested) {
    requested = true;
    loadEdition().catch(() => {
      requested = false;
    });
  }
  return () => {
    listeners.delete(listener);
  };
}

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
  const remote = base && enabled;
  const available = useSyncExternalStore(
    remote ? subscribe : inactive,
    remote ? getEdition : emptySnapshot,
    emptySnapshot
  );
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
