import { offlineBundleUrl, offlineKeys } from "@/lib/offline-keys";

const DOWNLOAD_CLASS =
  "border-border text-foreground-subtle hover:border-brand hover:text-brand inline-flex items-center rounded-full border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors";

export function ArchiveDownload({ month }: { month?: string }) {
  if (Object.keys(offlineKeys).length === 0) {
    return null;
  }

  const title = month ? "Download month" : "Download full archive";
  return (
    <a
      className={DOWNLOAD_CLASS}
      download
      href={offlineBundleUrl(month ?? "site")}
    >
      {title}{" "}
      <span aria-hidden="true" className="ml-1.5">
        ↓
      </span>
    </a>
  );
}
