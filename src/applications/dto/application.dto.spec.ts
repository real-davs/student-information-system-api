import { createApplicationSchema } from './create-application.dto.js';
import { submitApplicationSchema } from './submit-application.dto.js';
import { updateApplicationSchema } from './update-application.dto.js';

describe('application input', () => {
  const sent = {
    courseId: '00000000-0000-4000-8000-000000000003',
    intakeSchoolYear: 2027,
    lastCompletedStep: 1,
  };

  it('drops the status and creator from bodies, and the applicant from an update', () => {
    const extra = { ...sent, status: 'admitted', createdBy: 'someone-else' };

    expect(createApplicationSchema.parse(extra)).toEqual(sent);
    expect(updateApplicationSchema.parse({ ...extra, applicantId: sent.courseId })).toEqual(sent);
  });

  it.each([true, false, null])('refuses consent: %s on create and update', (consent) => {
    for (const schema of [createApplicationSchema, updateApplicationSchema]) {
      expect(schema.safeParse({ ...sent, consent }).success).toBe(false);
    }
  });

  it.each([
    { intakeSchoolYear: 2000 },
    { intakeSchoolYear: 2100 },
    { lastCompletedStep: 0 },
    { lastCompletedStep: 255 },
  ])('accepts %o', (change) => {
    expect(createApplicationSchema.safeParse({ ...sent, ...change }).success).toBe(true);
  });

  it.each([
    { courseId: undefined },
    { courseId: 'BSIT' },
    { intakeSchoolYear: 1999 },
    { intakeSchoolYear: 2101 },
    { intakeSchoolYear: 2027.5 },
    { lastCompletedStep: -1 },
    { lastCompletedStep: 256 },
  ])('refuses %o on create', (change) => {
    expect(createApplicationSchema.safeParse({ ...sent, ...change }).success).toBe(false);
  });

  it('submits only with consent', () => {
    expect(submitApplicationSchema.safeParse({ consent: true }).success).toBe(true);
    for (const body of [{}, { consent: false }, { consent: 'true' }, undefined]) {
      expect(submitApplicationSchema.safeParse(body).success).toBe(false);
    }
  });
});
