import { createApplicantSchema } from './create-applicant.dto.js';
import { updateApplicantSchema } from './update-applicant.dto.js';

describe('applicant DTOs', () => {
  const valid = {
    firstName: 'Maria',
    middleName: null,
    lastName: 'Dela Cruz',
    suffix: null,
    gender: 'female',
    birthDate: '2008-03-14',
    civilStatus: 'single',
    email: 'maria@example.com',
    contactNumber: '09123456789',
  };

  it('accepts a complete applicant', () => {
    expect(createApplicantSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects an invalid email', () => {
    expect(createApplicantSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
  });

  it('rejects a gender outside the enum', () => {
    expect(createApplicantSchema.safeParse({ ...valid, gender: 'other' }).success).toBe(false);
  });

  it('rejects a birth date that is not an ISO date', () => {
    expect(createApplicantSchema.safeParse({ ...valid, birthDate: '14/03/2008' }).success).toBe(false);
  });

  it('accepts a partial update', () => {
    expect(updateApplicantSchema.safeParse({ firstName: 'Ana' }).success).toBe(true);
    expect(updateApplicantSchema.safeParse({}).success).toBe(true);
  });

  it.each(['firstName', 'lastName', 'contactNumber'])('rejects a blank %s', (field) => {
    for (const blank of ['', '   ']) {
      expect(createApplicantSchema.safeParse({ ...valid, [field]: blank }).success).toBe(false);
      expect(updateApplicantSchema.safeParse({ [field]: blank }).success).toBe(false);
    }
  });

  it('trims the names and contact number', () => {
    const padded = { firstName: ' Maria ', lastName: ' Dela Cruz ', contactNumber: ' 09123456789 ' };
    const trimmed = { firstName: 'Maria', lastName: 'Dela Cruz', contactNumber: '09123456789' };

    expect(createApplicantSchema.parse({ ...valid, ...padded })).toMatchObject(trimmed);
    expect(updateApplicantSchema.parse(padded)).toEqual(trimmed);
  });

  it.each([
    ['firstName', 255],
    ['middleName', 255],
    ['lastName', 255],
    ['suffix', 10],
    ['contactNumber', 30],
  ])('limits %s to %i characters', (field, max) => {
    const withLength = (length: number) => ({ [field]: 'a'.repeat(length) });

    expect(createApplicantSchema.safeParse({ ...valid, ...withLength(max) }).success).toBe(true);
    expect(createApplicantSchema.safeParse({ ...valid, ...withLength(max + 1) }).success).toBe(false);
    expect(updateApplicantSchema.safeParse(withLength(max + 1)).success).toBe(false);
  });

  it('limits the email to 255 characters', () => {
    // Each label stays within DNS's 63, so only the total length is at fault.
    const email = `maria@${`${'a'.repeat(60)}.`.repeat(4)}example.com`;

    expect(createApplicantSchema.safeParse({ ...valid, email }).success).toBe(false);
  });

  it('accepts only a birth date before today', () => {
    vi.useFakeTimers({ now: new Date('2026-06-15T12:00:00Z') });
    const accepts = (birthDate: string) => updateApplicantSchema.safeParse({ birthDate }).success;

    expect(accepts('2026-06-14')).toBe(true);
    expect(accepts('2026-06-15')).toBe(false);
    expect(accepts('2027-01-01')).toBe(false);
    vi.useRealTimers();
  });
});
