import { ConflictException } from "@nestjs/common";
import { hasChanges, normalizeEmail, rejectDuplicateEmail } from "./utils.js";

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
  it("turns a wrapped unique violation into a conflict", () => {
    // The shape of DrizzleQueryError: the driver's error is the cause.
    const error = new Error("Failed query", {
      cause: Object.assign(new Error("duplicate"), { errcode: 2067 }),
    });

    expect(() => rejectDuplicateEmail(error)).toThrow(ConflictException);
  });

  it("rethrows any other error unchanged", () => {
    const error = new Error("connection lost");

    expect(() => rejectDuplicateEmail(error)).toThrow(error);
  });

  it("rethrows a value that has no error code", () => {
    expect(() => rejectDuplicateEmail(null)).toThrow();
  });
});

describe("hasChanges", () => {
  it("is false when every value is undefined", () => {
    expect(hasChanges({})).toBe(false);
    expect(hasChanges({ name: undefined })).toBe(false);
  });

  it("counts null as a change", () => {
    expect(hasChanges({ suffix: null })).toBe(true);
  });
});
