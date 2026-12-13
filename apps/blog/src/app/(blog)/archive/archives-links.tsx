import { offlineBundleUrl, offlineKeys } from "@/lib/offline-keys";

const DOWNLOAD_CLASS =
  "border-border text-foreground-subtle hover:border-brand hover:text-brand inline-flex items-center rounded-full border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors";

export function ArchiveDownload() {
  if (Object.keys(offlineKeys).length === 0) {
    return null;
  }

  return (
    <a className={DOWNLOAD_CLASS} download href={offlineBundleUrl("site")}>
      Download full archive{" "}
      <span aria-hidden="true" className="ml-1.5">
        ↓
      </span>
    </a>
  );
}
