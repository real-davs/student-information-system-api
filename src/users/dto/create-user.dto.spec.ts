import { createUserSchema } from "./create-user.dto.js";

describe("createUserSchema", () => {
  const valid = {
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    password: "x".repeat(12),
  };

  it("takes the four name parts", () => {
    expect(
      createUserSchema.safeParse({
        ...valid,
        middleName: "King",
        suffix: "III",
      }).success,
    ).toBe(true);
  });

  it("rejects a blank first name", () => {
    expect(
      createUserSchema.safeParse({ ...valid, firstName: "  " }).success,
    ).toBe(false);
  });

  it("rejects a suffix longer than 10 characters", () => {
    expect(
      createUserSchema.safeParse({ ...valid, suffix: "x".repeat(11) }).success,
    ).toBe(false);
  });

  it("rejects the old single name field", () => {
    const { firstName: _first, lastName: _last, ...rest } = valid;

    expect(createUserSchema.safeParse({ ...rest, name: "Ada" }).success).toBe(
      false,
    );
  });

  it("accepts a password of 12 to 128 characters", () => {
    expect(createUserSchema.safeParse(valid).success).toBe(true);
    expect(
      createUserSchema.safeParse({ ...valid, password: "x".repeat(128) })
        .success,
    ).toBe(true);
  });

  it("rejects a password shorter than 12 characters", () => {
    expect(
      createUserSchema.safeParse({ ...valid, password: "x".repeat(11) })
        .success,
    ).toBe(false);
  });

  it("rejects a password longer than 128 characters", () => {
    expect(
      createUserSchema.safeParse({ ...valid, password: "x".repeat(129) })
        .success,
    ).toBe(false);
  });
});
