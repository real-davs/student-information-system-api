import { ConflictException } from "@nestjs/common";
import { ruleCode } from "./enums/rule-code.js";
import { RuleViolation } from "./rule-violation.js";

describe("RuleViolation", () => {
  it("renders a 409 with the rule code and its context", () => {
    const violation = new RuleViolation(
      ruleCode.SectionFull,
      "The section is full.",
      { capacity: 40 },
    );

    expect(violation).toBeInstanceOf(ConflictException);
    expect(violation.getStatus()).toBe(409);
    expect(violation.getResponse()).toEqual({
      statusCode: 409,
      error: "Conflict",
      message: "The section is full.",
      rule: "section-full",
      capacity: 40,
    });
  });

  it("doesn't let the context replace the standard keys", () => {
    const violation = new RuleViolation(ruleCode.LastAdmin, "No.", {
      rule: "other",
      statusCode: 500,
    });

    expect(violation.getResponse()).toMatchObject({
      statusCode: 409,
      rule: "last-admin",
    });
  });

  it("uses hyphenated, unique codes", () => {
    const codes = Object.values(ruleCode);

    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
});
