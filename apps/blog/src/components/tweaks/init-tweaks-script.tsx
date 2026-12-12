import { INIT_TWEAKS_SCRIPT } from "./persistence";

export { INIT_TWEAKS_SCRIPT } from "./persistence";

export function InitTweaksScript() {
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: intentional no-FOUC inline script
    <script dangerouslySetInnerHTML={{ __html: INIT_TWEAKS_SCRIPT }} />
  );
}
