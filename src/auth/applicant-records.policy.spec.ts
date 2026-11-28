import { ApplicantRecordsPolicy } from "./applicant-records.policy.js";
import type { User } from "../users/users.schema.js";

describe("ApplicantRecordsPolicy", () => {
  const policy = new ApplicantRecordsPolicy();
  const userWith = (...roles: User["roles"]) => ({ roles }) as User;

  it("allows only admins, whatever else they hold", () => {
    expect(policy.manage(userWith("applicant", "admin"))).toBe(true);
    expect(
      policy.manage(userWith("applicant", "registrar", "student", "teacher")),
    ).toBe(false);
    expect(policy.manage(null)).toBe(false);
  });
});
