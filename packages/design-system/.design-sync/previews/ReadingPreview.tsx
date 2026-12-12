import { ReadingPreview } from "@howardism/design-system";

export const Light = () => <ReadingPreview />;

export const Dark = () => <ReadingPreview mode="dark" />;

export const Sepia = () => (
  <ReadingPreview lang="zh-Hant" leading="relaxed" mode="sepia" textSize="l" />
);
