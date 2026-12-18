import { renderCard } from "../src/lib/og/card";

const image = await renderCard();
await Bun.write(new URL("../public/og-default.png", import.meta.url), image);
