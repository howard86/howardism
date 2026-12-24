import { expect, it } from "bun:test";
import { scanBuildBytes } from "../content/scan-build-output";

const encode = (text: string) => new TextEncoder().encode(text);

it("rejects secrets without printing them", () => {
  const secret = "very-private-token-123";
  expect(() =>
    scanBuildBytes(encode(`prefix ${secret} suffix`), [secret])
  ).toThrow("Credential found");
  let failure: unknown;
  try {
    scanBuildBytes(encode(secret), [secret]);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(Error);
  expect(String(failure)).not.toContain(secret);
  expect(() => scanBuildBytes(encode("@aws-sdk/client-s3"), [secret])).toThrow(
    "Publication tooling"
  );
});
