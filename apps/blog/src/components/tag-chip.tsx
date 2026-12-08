import { cn } from "@howardism/ui/lib/utils";

interface TagChipProps {
  className?: string;
  tag: string;
}

export function TagChip({ tag, className }: TagChipProps) {
  return (
    <span
      className={cn(
        "text-brand font-mono text-[0.625rem] font-medium tracking-[0.16em] uppercase",
        className
      )}
    >
      {tag}
    </span>
  );
}
