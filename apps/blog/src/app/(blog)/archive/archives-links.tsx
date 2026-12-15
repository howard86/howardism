"use client";

import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import Link from "next/link";
import { offlineKeys } from "@/lib/offline-keys";

import { retryEditionManifest, useEditionManifest } from "./edition-manifest";

const DOWNLOAD_CLASS =
  "text-foreground inline-flex min-h-11 cursor-pointer items-center py-2 text-sm font-medium underline underline-offset-4 hover:decoration-2";
const STATUS_CLASS = "text-muted-foreground text-sm leading-relaxed";
const DOWNLOAD_BASE = process.env.NEXT_PUBLIC_OFFLINE_BUNDLES;
const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"];
const SIZE_FORMAT = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

type Download = EditionManifest["releases"][number]["downloads"][number];

function formatSize(bytes: number): string {
  const unit = Math.min(
    Math.floor(Math.log10(bytes) / 3),
    SIZE_UNITS.length - 1
  );
  return `${SIZE_FORMAT.format(bytes / 1000 ** unit)} ${SIZE_UNITS[unit]}`;
}

export function ArchiveDownloadStatus({
  base = DOWNLOAD_BASE,
}: {
  base?: string;
}) {
  const signed = Object.keys(offlineKeys).length > 0;
  const manifest = useEditionManifest(Boolean(base) && signed);
  if (!signed) {
    return (
      <p className={`${STATUS_CLASS} mt-3`}>
        Downloads and offline saving are unavailable on this version of the
        site.
      </p>
    );
  }
  if (!base || manifest) {
    return null;
  }
  return (
    <div className={`${STATUS_CLASS} flex flex-wrap items-center gap-2`}>
      <p role="status">
        {manifest === null
          ? "Could not load archive downloads."
          : "Loading archive downloads…"}
      </p>
      {manifest === null && (
        <button
          className={DOWNLOAD_CLASS}
          onClick={retryEditionManifest}
          type="button"
        >
          Retry downloads
        </button>
      )}
    </div>
  );
}

function downloadUrl(
  name: string,
  asset: Download | undefined,
  base: string | undefined,
  local: boolean
): string | undefined {
  if (!base) {
    return local ? `/offline/${name}` : undefined;
  }
  const url = asset?.url;
  return url?.startsWith(`${base}/`) && url.endsWith(`/${name}`)
    ? url
    : undefined;
}

export function ArchiveDownload({
  no,
  full = false,
  local = false,
  base = DOWNLOAD_BASE,
  showImport = false,
}: {
  no: number;
  full?: boolean;
  local?: boolean;
  base?: string;
  showImport?: boolean;
}) {
  const signed = Object.keys(offlineKeys).length > 0;
  const manifest = useEditionManifest(Boolean(base) && signed);
  if (!signed || (base && !manifest)) {
    return null;
  }
  const issueName = `issue-${no}.howardism`;
  const options = full
    ? [
        {
          label: "Download full archive",
          name: "howardism-full.howardism",
          unavailable: "Full reader snapshot unavailable.",
        },
      ]
    : [
        {
          label: `Download issue ${no}`,
          name: issueName,
          unavailable: "Issue bundle unavailable.",
        },
        {
          label: `Full Markdown ZIP · Issue ${no}`,
          name: `howardism-${no}-markdown.zip`,
          unavailable: "Public MDX ZIP unavailable.",
        },
      ];
  const downloads = manifest?.releases.find(
    (entry) => entry.no === no
  )?.downloads;
  const items = options.map((option) => {
    const asset = downloads?.find((file) => file.name === option.name);
    const href = downloadUrl(option.name, asset, base, local);
    return { ...option, href, asset };
  });
  if (!items.some(({ href }) => href)) {
    return (
      <p className={STATUS_CLASS}>
        {full
          ? "Full reader snapshot unavailable."
          : "Issue downloads unavailable."}
      </p>
    );
  }

  const checksums = items.flatMap(({ asset, href }) =>
    href && asset ? [asset] : []
  );
  const canImport =
    showImport && items.some(({ href, name }) => href && name === issueName);
  return (
    <div className={full ? "min-w-0" : "mt-2 min-w-0"}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {items.map(({ asset, href, label, name, unavailable }) => {
          if (!href) {
            return (
              <span className={STATUS_CLASS} key={name}>
                {unavailable}
              </span>
            );
          }
          const sizeId = `archive-${no}-${name}-size`;
          return (
            <span
              className="inline-flex flex-wrap items-center gap-x-2"
              key={name}
            >
              <a
                aria-describedby={asset ? sizeId : undefined}
                className={
                  full
                    ? "bg-foreground text-background hover:bg-muted-foreground inline-flex min-h-11 items-center rounded-full px-5 py-2 text-sm font-medium transition-colors"
                    : DOWNLOAD_CLASS
                }
                download
                href={href}
              >
                {label}
                <span aria-hidden="true" className="ml-1.5">
                  ↓
                </span>
              </a>
              {asset ? (
                <span className={`${STATUS_CLASS} shrink-0`} id={sizeId}>
                  {formatSize(asset.bytes)}
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
      {canImport ? (
        <Link className={DOWNLOAD_CLASS} href="/shelf#offline-reading">
          Import issue {no} on Shelf
        </Link>
      ) : null}
      {checksums.length > 0 && (
        <details className="text-muted-foreground max-w-[65ch] font-mono text-xs leading-relaxed">
          <summary className="hover:text-foreground cursor-pointer py-2 transition-colors">
            SHA-256 checksums
          </summary>
          <dl className="mt-2 space-y-1">
            {checksums.map(({ name, sha256 }) => (
              <div key={name}>
                <dt className="break-all">{name}</dt>
                <dd className="break-all">{sha256}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}
