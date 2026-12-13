import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import type { OfflineManifest, SignedManifest } from "./offline";
import { SignedManifestSchema, sha256, verifyManifest } from "./offline";

const INVALID_SIGNATURE = /Invalid offline manifest signature/u;
const UNKNOWN_KEY = /Unknown offline signing key: reader/u;
const INHERITED_KEY = /Unknown offline signing key: toString/u;
const UNSAFE_PATH = /Unsafe offline file path/u;
const INVALID_SPKI = /Invalid Ed25519 SPKI public key/u;

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keys = {
  reader: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
};
const manifest: OfflineManifest = {
  appBuild: "build",
  createdAt: "2026-12-12T00:00:00.000Z",
  files: [
    {
      bytes: 0,
      locale: "zh-TW",
      path: "/zh-TW/articles/one/__next.$d$slug.txt",
      sha256: "a".repeat(64),
      slug: "one",
    },
  ],
  kid: "reader",
  release: "release",
  schemaVersion: 1,
  scope: "month:2026-12",
};

function envelope(value: unknown): SignedManifest {
  const text = JSON.stringify(value, null, 2);
  return {
    manifest: text,
    signature: sign(null, new TextEncoder().encode(text), privateKey).toString(
      "base64"
    ),
  };
}

test("verifies exact UTF-8 bytes and rejects manifest or signature tampering", async () => {
  const original = { ...manifest, release: "發行" };
  const signed = envelope(original);
  assert.deepEqual(await verifyManifest(signed, keys), original);
  await assert.rejects(
    verifyManifest({ ...signed, manifest: JSON.stringify(original) }, keys),
    INVALID_SIGNATURE
  );
  const replacement = signed.signature.startsWith("A") ? "B" : "A";
  const altered = `${replacement}${signed.signature.slice(1)}`;
  await assert.rejects(
    verifyManifest({ ...signed, signature: altered }, keys),
    INVALID_SIGNATURE
  );
});

test("requires a configured own key and a strict signature envelope", async () => {
  await assert.rejects(verifyManifest(envelope(manifest), {}), UNKNOWN_KEY);
  await assert.rejects(
    verifyManifest(envelope({ ...manifest, kid: "toString" }), {}),
    INHERITED_KEY
  );
  const signed = envelope(manifest);
  assert.equal(
    SignedManifestSchema.safeParse({ ...signed, extra: true }).success,
    false
  );
  assert.equal(
    SignedManifestSchema.safeParse({ ...signed, signature: "a".repeat(88) })
      .success,
    false
  );
});

test("verifies numbered issues alongside legacy month bundles", async () => {
  const issue = { ...manifest, scope: "issue:42" };
  assert.deepEqual(await verifyManifest(envelope(issue), keys), issue);
  assert.deepEqual(await verifyManifest(envelope(manifest), keys), manifest);
});

test("rejects signed unsafe paths and malformed manifests", async () => {
  for (const path of [
    "articles/one/index.html",
    "//other.test/index.html",
    "/articles/../index.html",
    "/articles/%2E%2e/index.html",
    "/articles/%252e%252e/index.html",
    "/articles%2fone/index.html",
    "/articles\\one/index.html",
    "/articles/one/index.html?other",
    "/articles/one/index.html#other",
    "/assets/raw.MDX",
  ]) {
    await assert.rejects(
      verifyManifest(
        envelope({ ...manifest, files: [{ ...manifest.files[0], path }] }),
        keys
      ),
      UNSAFE_PATH
    );
  }
  for (const invalid of [
    { ...manifest, extra: true },
    { ...manifest, scope: "month:2026-13" },
    { ...manifest, scope: "issue:0" },
    { ...manifest, scope: "issue:01" },
    { ...manifest, scope: "issue:9007199254740992" },
    { ...manifest, files: [...manifest.files, ...manifest.files] },
    { ...manifest, files: [{ ...manifest.files[0], bytes: -1 }] },
    { ...manifest, files: [{ ...manifest.files[0], locale: null }] },
  ]) {
    await assert.rejects(verifyManifest(envelope(invalid), keys));
  }
});

test("hashes only the bytes inside a typed-array view", async () => {
  const bytes = new TextEncoder().encode("XabcX").subarray(1, 4);
  assert.equal(
    await sha256(bytes),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  );
});

test("uses strict Ed25519 fallback only for WebCrypto NotSupportedError", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    crypto.subtle,
    "importKey"
  );
  let failure = new DOMException("Ed25519 unavailable", "NotSupportedError");
  Object.defineProperty(crypto.subtle, "importKey", {
    configurable: true,
    value: () => Promise.reject(failure),
  });
  try {
    const signed = envelope(manifest);
    assert.deepEqual(await verifyManifest(signed, keys), manifest);
    await assert.rejects(
      verifyManifest({ ...signed, manifest: `${signed.manifest}\n` }, keys),
      INVALID_SIGNATURE
    );

    const spki = Buffer.from(keys.reader, "base64");
    const wrongAlgorithm = Buffer.from(spki);
    wrongAlgorithm[8] = 0x6e;
    for (const malformed of [wrongAlgorithm, spki.subarray(1)]) {
      await assert.rejects(
        verifyManifest(signed, { reader: malformed.toString("base64") }),
        INVALID_SPKI
      );
    }

    const identityKey = Buffer.concat([spki.subarray(0, 12), Buffer.alloc(32)]);
    identityKey[12] = 1;
    const identitySignature = Buffer.alloc(64);
    identitySignature[0] = 1;
    await assert.rejects(
      verifyManifest(
        { ...signed, signature: identitySignature.toString("base64") },
        { reader: identityKey.toString("base64") }
      ),
      INVALID_SIGNATURE
    );

    failure = new DOMException("Invalid key data", "DataError");
    await assert.rejects(
      verifyManifest(signed, keys),
      (error) => error === failure
    );
  } finally {
    if (descriptor) {
      Object.defineProperty(crypto.subtle, "importKey", descriptor);
    } else {
      Reflect.deleteProperty(crypto.subtle, "importKey");
    }
  }
});
