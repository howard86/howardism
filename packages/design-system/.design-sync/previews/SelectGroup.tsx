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

export const GroupedKinds = () => (
  <div className="h-80">
    <Select defaultOpen defaultValue="concept">
      <SelectTrigger aria-label="Article kind" style={{ width: 256 }}>
        <SelectValue placeholder="Article kind" />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectScrollUpArrow />
        <SelectList>
          <SelectGroup>
            <SelectGroupLabel>Notes</SelectGroupLabel>
            <SelectItem value="concept">Concept</SelectItem>
            <SelectItem value="entity">Entity</SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectGroup>
            <SelectGroupLabel>Longer form</SelectGroupLabel>
            <SelectItem value="essay">Essay</SelectItem>
            <SelectItem value="index">Index</SelectItem>
          </SelectGroup>
        </SelectList>
        <SelectScrollDownArrow />
      </SelectContent>
    </Select>
  </div>
);
