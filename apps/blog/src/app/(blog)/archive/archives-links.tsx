import { offlineBundleUrl, offlineKeys } from "@/lib/offline-keys";

const DOWNLOAD_CLASS =
  "border-border text-foreground-subtle hover:border-brand hover:text-brand inline-flex items-center rounded-full border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors";

export function ArchiveDownload({
  no,
  full = false,
}: {
  no: number;
  full?: boolean;
}) {
  if (!Object.keys(offlineKeys).length) {
    return null;
  }
  const links = full
    ? [["howardism-full.howardism", "Download full archive"]]
    : [
        [`issue-${no}.howardism`, `Download issue ${no}`],
        [`howardism-${no}-markdown.zip`, `Markdown ZIP · Issue ${no}`],
      ];
  return links.map(([name, title]) => (
    <a
      className={DOWNLOAD_CLASS}
      download
      href={offlineBundleUrl(no, name)}
      key={name}
    >
      {title}{" "}
      <span aria-hidden="true" className="ml-1.5">
        ↓
      </span>
    </a>
  ));
}
