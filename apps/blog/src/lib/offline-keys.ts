export const offlineKeys: Record<string, string> = JSON.parse(
  process.env.NEXT_PUBLIC_OFFLINE_KEYS || "{}"
);
