import { useMemo, useSyncExternalStore } from "react";

import { throttle } from "@/utils/throttle";

export default function useHasScrolled({
  offsetPx = 0,
  throttleMs = 100,
  defaultScrolled = false,
}) {
  const store = useMemo(() => {
    let scrolled = defaultScrolled;
    return {
      getServerSnapshot: () => defaultScrolled,
      getSnapshot: () => scrolled,
      subscribe(notify: () => void) {
        const update = () => {
          const next = window.scrollY > offsetPx;
          if (next !== scrolled) {
            scrolled = next;
            notify();
          }
        };
        const onScroll = throttle(update, throttleMs);
        window.addEventListener("scroll", onScroll, { passive: true });
        update();
        return () => {
          onScroll.cancel();
          window.removeEventListener("scroll", onScroll);
        };
      },
    };
  }, [defaultScrolled, offsetPx, throttleMs]);

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
}
