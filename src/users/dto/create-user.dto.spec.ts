import { createUserSchema } from "./create-user.dto.js";

describe("createUserSchema", () => {
  const valid = {
    name: "Ada",
    email: "ada@example.com",
    password: "x".repeat(12),
  };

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
