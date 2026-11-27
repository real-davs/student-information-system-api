import { ConflictException } from "@nestjs/common";
import { normalizeEmail, rejectDuplicateEmail } from "./utils.js";

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Ada@Example.com ")).toBe("ada@example.com");
  });

  it("applies Unicode NFC so decomposed and composed forms match", () => {
    // "e" followed by a combining acute accent (U+0301) must become the single code point U+00E9
    const decomposed = "jose" + String.fromCharCode(0x0301) + "@example.com";
    const composed = "jos" + String.fromCharCode(0x00e9) + "@example.com";

    expect(normalizeEmail(decomposed)).toBe(composed);
  });
});

describe("rejectDuplicateEmail", () => {
  it("turns a unique violation into a conflict", () => {
    const error = Object.assign(new Error("duplicate"), { sqlState: "23505" });

    expect(() => rejectDuplicateEmail(error)).toThrow(ConflictException);
  });

  it("rethrows any other error unchanged", () => {
    const error = new Error("connection lost");

    expect(() => rejectDuplicateEmail(error)).toThrow(error);
  });

  it("rethrows a value that has no SQL state", () => {
    expect(() => rejectDuplicateEmail(null)).toThrow();
  });
});
