import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@howardism/design-system";

const Palette = ({ defaultQuery }: { defaultQuery?: string }) => (
  <Command
    className="border-border w-96 rounded-lg border shadow-md"
    defaultQuery={defaultQuery}
  >
    <CommandInput aria-label="Search notes" placeholder="Search notes..." />
    <CommandList>
      <CommandEmpty>No notes found.</CommandEmpty>
      <CommandGroup>
        <CommandGroupLabel>Articles</CommandGroupLabel>
        <CommandItem value="agent-context-files">
          Agent Context Files
        </CommandItem>
        <CommandItem value="benchmark-contamination-checks">
          Benchmark Contamination Checks
        </CommandItem>
        <CommandItem value="harness-swap-vs-rerun-noise">
          Harness Swap vs. Rerun Noise
        </CommandItem>
      </CommandGroup>
      <CommandSeparator />
      <CommandGroup>
        <CommandGroupLabel>Go to</CommandGroupLabel>
        <CommandItem value="questions">Questions</CommandItem>
        <CommandItem value="shelf">Shelf</CommandItem>
      </CommandGroup>
    </CommandList>
  </Command>
);

export const SearchPalette = () => <Palette />;

export const NoResults = () => <Palette defaultQuery="quantum gravity" />;
