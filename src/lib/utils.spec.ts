import { ConflictException } from "@nestjs/common";
import {
  fullName,
  hasChanges,
  isUniqueViolation,
  normalizeEmail,
  rejectDuplicateEmail,
  rejectReferenced,
} from "./utils.js";

describe("fullName", () => {
  it("joins first, middle, last, then the suffix", () => {
    expect(
      fullName({
        firstName: "Jose",
        middleName: "Protacio",
        lastName: "Rizal",
        suffix: "Jr.",
      }),
    ).toBe("Jose Protacio Rizal Jr.");
  });

  it("skips a null or omitted middle name and suffix", () => {
    expect(
      fullName({
        firstName: "Jose",
        middleName: null,
        lastName: "Rizal",
        suffix: null,
      }),
    ).toBe("Jose Rizal");
    expect(fullName({ firstName: "Jose", lastName: "Rizal" })).toBe(
      "Jose Rizal",
    );
  });

  it("leaves no double space for a blank part", () => {
    expect(
      fullName({ firstName: "Jose", middleName: "  ", lastName: "Rizal" }),
    ).toBe("Jose Rizal");
  });

  it("trims each part", () => {
    expect(fullName({ firstName: " Jose ", lastName: " Rizal " })).toBe(
      "Jose Rizal",
    );
  });
});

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
    // The thrown value is null, so there is no message or class to match.
    // oxlint-disable-next-line vitest/require-to-throw-message
    expect(() => rejectDuplicateEmail(null)).toThrow();
  });
});

describe("isUniqueViolation", () => {
  const error = new Error("Failed query", {
    cause: Object.assign(
      new Error("UNIQUE constraint failed: applicants.user_id"),
      { errcode: 2067 },
    ),
  });

  it("can ask about one column", () => {
    expect(isUniqueViolation(error)).toBe(true);
    expect(isUniqueViolation(error, "applicants.user_id")).toBe(true);
    expect(isUniqueViolation(error, "applicants.email")).toBe(false);
  });
});

describe("rejectReferenced", () => {
  const failure = (errcode: number, message: string) =>
    new Error("Failed query", {
      cause: Object.assign(new Error(message), { errcode }),
    });

  // 1811 is what `on delete restrict` raises.
  it.each([787, 1811])("turns foreign key error %i into a conflict", (code) => {
    expect(() =>
      rejectReferenced("In use")(
        failure(code, "FOREIGN KEY constraint failed"),
      ),
    ).toThrow(ConflictException);
  });

  it("leaves another trigger's error alone", () => {
    const error = failure(1811, "no deletes on Sundays");

    expect(() => rejectReferenced("In use")(error)).toThrow(error);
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
