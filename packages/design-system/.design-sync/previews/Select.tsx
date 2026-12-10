import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectList,
  SelectScrollDownArrow,
  SelectScrollUpArrow,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@howardism/design-system";

export const Domains = () => (
  <div className="h-80 w-72">
    <Select defaultOpen defaultValue="evals">
      <SelectTrigger aria-label="Choose a domain" className="w-full">
        <SelectValue placeholder="Choose a domain" />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectScrollUpArrow />
        <SelectList>
          <SelectGroup>
            <SelectGroupLabel>Domains</SelectGroupLabel>
            <SelectItem value="agents">Agent Systems</SelectItem>
            <SelectItem value="evals">Evals & Benchmarks</SelectItem>
            <SelectItem value="interpretability">Interpretability</SelectItem>
            <SelectItem value="alignment-and-safety">
              Alignment &amp; Safety
            </SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectGroup>
            <SelectGroupLabel>Other</SelectGroupLabel>
            <SelectItem value="syntheses">Syntheses</SelectItem>
          </SelectGroup>
        </SelectList>
        <SelectScrollDownArrow />
      </SelectContent>
    </Select>
  </div>
);
