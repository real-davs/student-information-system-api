import { updateUserSchema } from "./update-user.dto.js";

describe("updateUserSchema", () => {
  it("accepts an email alone", () => {
    expect(
      updateUserSchema.safeParse({ email: "ada@example.com" }).success,
    ).toBe(true);
  });

  it("accepts the first and last names", () => {
    expect(
      updateUserSchema.safeParse({ firstName: "Ada", lastName: "Lovelace" })
        .success,
    ).toBe(true);
  });

  it("needs the first and last names to change any part", () => {
    const result = updateUserSchema.safeParse({ middleName: "King" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["firstName"],
      ["lastName"],
    ]);
  });
});
