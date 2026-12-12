export const offlineKeys: Record<string, string> = JSON.parse(
  process.env.NEXT_PUBLIC_OFFLINE_KEYS || "{}"
);

export function offlineBundleUrl(name: string): string {
  const base = process.env.NEXT_PUBLIC_OFFLINE_BUNDLES || "/offline";
  return `${base}/${name}.howardism`;
}
