import { changeApplicationStatusSchema } from "./change-application-status.dto.js";
import { createApplicationSchema } from "./create-application.dto.js";
import { updateApplicationSchema } from "./update-application.dto.js";

describe("application status input", () => {
  it.each(["under-review", "admitted", "waitlisted", "rejected"])(
    "lets a review set %s",
    (status) => {
      expect(changeApplicationStatusSchema.safeParse({ status }).success).toBe(
        true,
      );
    },
  );

  it.each(["draft", "submitted", "unknown"])("refuses %s", (status) => {
    expect(changeApplicationStatusSchema.safeParse({ status }).success).toBe(
      false,
    );
  });

  it("drops status and owner from create and update bodies", () => {
    const sent = {
      intakeSchoolYear: 2027,
      lastCompletedStep: 1,
      consent: true,
      status: "admitted",
      applicantId: "someone-else",
    };

    for (const schema of [createApplicationSchema, updateApplicationSchema]) {
      expect(schema.parse(sent)).toEqual({
        intakeSchoolYear: 2027,
        lastCompletedStep: 1,
        consent: true,
      });
    }
  });
});
