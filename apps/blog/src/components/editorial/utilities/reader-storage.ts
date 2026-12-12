const SAVED_KEY = "howardism:journal:saved";
const SECTION_PREFIX = "howardism:journal:section:";
const EMPTY: readonly string[] = [];

const listeners = new Set<() => void>();
let saved: readonly string[] | undefined;

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function syncSaved(event: StorageEvent) {
  if (event.key === null || event.key === SAVED_KEY) {
    saved = undefined;
    notify();
  }
}

export function subscribeSaved(listener: () => void) {
  if (listeners.size === 0) {
    saved = undefined;
    window.addEventListener("storage", syncSaved);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", syncSaved);
    }
  };
}

export function getServerSaved() {
  return EMPTY;
}

export function getSaved() {
  if (saved) {
    return saved;
  }
  try {
    const raw: unknown = JSON.parse(
      window.localStorage.getItem(SAVED_KEY) ?? "null"
    );
    saved = Array.isArray(raw)
      ? [
          ...new Set(
            raw.filter((entry): entry is string => typeof entry === "string")
          ),
        ]
      : EMPTY;
  } catch {
    saved = EMPTY;
  }
  return saved;
}

export function toggleSaved(slug: string) {
  const current = getSaved();
  saved = current.includes(slug)
    ? current.filter((entry) => entry !== slug)
    : [slug, ...current];
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
  } catch {
    // Keep the current tab usable when storage is unavailable.
  }
  notify();
}

export function readSection(slug: string) {
  try {
    return window.localStorage.getItem(SECTION_PREFIX + slug);
  } catch {
    return null;
  }
}

export function writeSection(slug: string, section: string) {
  try {
    window.localStorage.setItem(SECTION_PREFIX + slug, section);
  } catch {
    // Reading remains available when storage is blocked.
  }
}
