export interface PassageSource {
  href: string;
  id: string;
  title: string;
}

export function PassageSources({
  sources,
  onNavigate,
  chinese,
}: {
  sources?: PassageSource[];
  onNavigate?: (id: string) => void;
  chinese?: boolean;
}) {
  if (!sources?.length) {
    return null;
  }
  return (
    <details className="border-border border-y py-3">
      <summary className="text-foreground-subtle cursor-pointer font-mono text-xs">
        {chinese ? "文中引用" : "Cited passages"} ({sources.length})
      </summary>
      <ol className="font-body mt-4 space-y-4 text-sm">
        {sources.map(({ href, id, title }) => (
          <li key={href}>
            <a
              className="hover:text-brand underline underline-offset-2"
              href={href}
              rel="noopener noreferrer"
              target="_blank"
            >
              {title} ↗
            </a>
            <a
              className="text-muted-foreground mt-1 block font-mono text-xs hover:underline"
              href={`#${id}`}
              onClick={
                onNavigate
                  ? (event) => {
                      if (
                        event.defaultPrevented ||
                        event.button !== 0 ||
                        event.altKey ||
                        event.ctrlKey ||
                        event.metaKey ||
                        event.shiftKey
                      ) {
                        return;
                      }
                      event.preventDefault();
                      onNavigate(id);
                    }
                  : undefined
              }
            >
              {chinese ? "前往段落" : "Go to passage"} →
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}
