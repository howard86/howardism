import { expect, it } from "bun:test";
import { dirname, relative, resolve } from "node:path";
import { z } from "zod";
import turbo from "../../../../turbo.json";
import { REPO_ROOT } from "../content/paths";

it("passes the Pages build target through Turbo's strict environment", () => {
  expect(turbo.globalEnv).toContain("DEPLOY_TARGET");
});

it("includes the effective shared lint policy in each app's cache key", async () => {
  const shared = resolve(REPO_ROOT, "biome.shared.jsonc");
  const configs = [
    "biome.json",
    ...new Bun.Glob("apps/*/biome.json{,c}").scanSync(REPO_ROOT),
  ];
  expect(configs.length).toBeGreaterThan(1);
  await Promise.all(
    configs.map(async (config) => {
      const path = resolve(REPO_ROOT, config);
      const { extends: extensions } = z
        .object({ extends: z.array(z.string()) })
        .parse(Bun.JSONC.parse(await Bun.file(path).text()));
      expect(extensions.at(-1)).toBe(
        config === "biome.json"
          ? "./biome.shared.jsonc"
          : relative(dirname(path), shared)
      );
      if (config !== "biome.json") {
        for (const input of [path, shared, resolve(REPO_ROOT, "biome.json")]) {
          expect(turbo.tasks.lint.inputs).toContain(
            relative(dirname(path), input)
          );
        }
      }
    })
  );
});
