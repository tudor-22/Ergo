import { describe, expect, it } from "vitest";
import { browserAddress } from "./address";

describe("in-app web addresses", () => {
  it.each([
    ["example.com", "https://example.com/"],
    ["https://www.iana.org/domains/example?view=1#intro", "https://www.iana.org/domains/example?view=1#intro"],
    ["http://example.com", "http://example.com/"],
    ["localhost:3000/demo", "http://localhost:3000/demo"],
    ["[::1]:4300", "http://[::1]:4300/"],
    ["127.0.0.1:8080", "http://127.0.0.1:8080/"],
  ])("normalizes %s", (raw, expected) => {
    expect(browserAddress(raw)).toBe(expected);
  });
  it.each(["javascript:alert(1)", "data:text/html,hi", "file:///test.html", "https://user:pass@example.com", "about:blank", "https://", "chrome://settings", ""])
    ("rejects %s", raw => expect(() => browserAddress(raw)).toThrow());
});
