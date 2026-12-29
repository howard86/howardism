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
    <details className="border-border border-y">
      <summary className="font-interface text-muted-foreground hover:text-brand min-h-11 cursor-pointer py-3 text-[13px] font-medium">
        {chinese ? "文中引用" : "Cited passages"} ({sources.length})
      </summary>
      <ol className="font-body mb-4 space-y-4 text-sm">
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
              className="source-link font-mono"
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
