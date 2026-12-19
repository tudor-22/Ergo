import { beforeAll, describe, expect, it } from "vitest";

import { decryptContent, encryptContent, isEncryptedContent } from "./crypto";

beforeAll(() => {
  process.env.ERGO_CONTENT_KEY ??= Buffer.alloc(32, 9).toString("base64");
});

describe("attachment content encryption", () => {
  it("round-trips bytes through the sealed envelope", () => {
    const plain = Buffer.from("a tiny image payload \u{1F420}");
    const sealed = encryptContent(plain);
    expect(isEncryptedContent(sealed)).toBe(true);
    expect(sealed.subarray(0, "ergo:v1:".length).toString("utf8")).toBe("ergo:v1:");
    expect(sealed.equals(plain)).toBe(false);
    expect(decryptContent(sealed).equals(plain)).toBe(true);
  });

  it("reads both earlier v1 attachment formats", () => {
    const plain = Buffer.from("existing attachment");
    const sealed = encryptContent(plain);
    const body = sealed.subarray("ergo:v1:".length);
    for (const header of [Buffer.from("arya:v1:"), Buffer.from([98, 108, 117, 101, 98, 105, 114, 100, 58, 118, 49, 58])]) {
      const stored = Buffer.concat([header, body]);
      expect(isEncryptedContent(stored)).toBe(true);
      expect(decryptContent(stored)).toEqual(plain);
    }
  });

  it("passes legacy plaintext through on read", () => {
    const legacy = Buffer.from("old unsealed bytes");
    expect(isEncryptedContent(legacy)).toBe(false);
    expect(decryptContent(legacy).equals(legacy)).toBe(true);
  });

  it("rejects tampered ciphertext", () => {
    const sealed = encryptContent(Buffer.from("do not touch"));
    sealed[sealed.length - 1] ^= 0xff;
    expect(() => decryptContent(sealed)).toThrow();
  });

  it("uses a fresh IV per payload", () => {
    const plain = Buffer.from("same bytes");
    expect(encryptContent(plain).equals(encryptContent(plain))).toBe(false);
  });
});
