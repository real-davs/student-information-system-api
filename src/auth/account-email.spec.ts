import { accountEmail } from "./account-email.js";

describe("accountEmail", () => {
  it("returns the body email trimmed and lowercased", () => {
    expect(accountEmail({ body: { email: "  Ada@Example.COM " } })).toBe(
      "ada@example.com",
    );
  });

  it("returns an empty string when there is no email", () => {
    expect(accountEmail({})).toBe("");
    expect(accountEmail({ body: {} })).toBe("");
  });

  it("returns an empty string for a non-string email", () => {
    expect(accountEmail({ body: { email: 42 } })).toBe("");
  });
});
