export const offlineKeys: Record<string, string> = JSON.parse(
  process.env.NEXT_PUBLIC_OFFLINE_KEYS || "{}"
);

export function offlineBundleUrl(no: number, name: string): string {
  const base = process.env.NEXT_PUBLIC_OFFLINE_BUNDLES;
  return base ? `${base}/content-${no}/${name}` : `/offline/${name}`;
}
