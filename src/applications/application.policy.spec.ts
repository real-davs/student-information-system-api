import type { User } from '../users/entities/user.entity.js';
import { ApplicantPolicy } from '../applicants/applicant.policy.js';
import { ApplicationDocumentPolicy } from './application-documents/application-document.policy.js';
import { ApplicationPolicy } from './application.policy.js';

const as = (id: string, ...roles: User['roles']) => ({ id, roles }) as User;
const draft = { ownerId: 'owner', open: true };
const submitted = { ownerId: 'owner', open: false };

describe.each([
  ['ApplicantPolicy', new ApplicantPolicy()],
  ['ApplicationPolicy', new ApplicationPolicy()],
  ['ApplicationDocumentPolicy', new ApplicationDocumentPolicy()],
])('%s', (_name, policy) => {
  it('gives student and teacher nothing, even on a record they own', () => {
    const user = as('owner', 'student', 'teacher');

    for (const ability of ['read', 'create', 'change'] as const) {
      expect(policy[ability](user)).toBe(false);
    }
    for (const ability of ['view', 'update', 'delete'] as const) {
      expect(policy[ability](user, draft)).toBe(false);
    }
  });

  it('lets an applicant see their own, and change it while open', () => {
    const owner = as('owner', 'applicant', 'student');

    expect(policy.view(owner, submitted)).toBe(true);
    expect(policy.update(owner, draft)).toBe(true);
    // Only admins delete applicant profiles and applications.
    const deletes = policy instanceof ApplicationDocumentPolicy;
    expect(policy.delete(owner, draft)).toBe(deletes);
    // An application's draft state is checked by the write, which answers 409.
    expect(policy.update(owner, submitted)).toBe(policy instanceof ApplicationPolicy);
    expect(policy.delete(owner, submitted)).toBe(false);
  });

  it('hides records from other applicants', () => {
    const other = as('other', 'applicant');

    expect(policy.view(other, draft)).toBe(false);
    expect(policy.update(other, draft)).toBe(false);
  });

  it('lets a registrar read everything and change nothing', () => {
    const registrar = as('r', 'registrar');

    expect(policy.read(registrar)).toBe(true);
    // Registrars create applications for applicants.
    expect(policy.create(registrar)).toBe(policy instanceof ApplicationPolicy);
    expect(policy.change(registrar)).toBe(false);
    expect(policy.view(registrar, draft)).toBe(true);
    expect(policy.update(registrar, draft)).toBe(false);
    expect(policy.delete(registrar, draft)).toBe(false);
  });

  it('lets an admin change anything, but create only as an applicant', () => {
    const admin = as('a', 'admin');

    expect(policy.view(admin, submitted)).toBe(true);
    expect(policy.update(admin, submitted)).toBe(true);
    expect(policy.delete(admin, submitted)).toBe(true);
    expect(policy.create(admin)).toBe(false);
    expect(policy.create(as('a', 'admin', 'applicant'))).toBe(true);
  });

  it('denies a guest', () => {
    expect(policy.read(null)).toBe(false);
    expect(policy.view(null, draft)).toBe(false);
  });
});

describe('ApplicationPolicy workflow', () => {
  const policy = new ApplicationPolicy();

  it('lets only admins delete, restore and force delete', () => {
    for (const ability of ['delete', 'restore', 'forceDelete'] as const) {
      expect(policy[ability](as('a', 'admin'))).toBe(true);
      expect(policy[ability](as('owner', 'applicant', 'registrar'))).toBe(false);
    }
  });

  it('keeps the submit route to applicants', () => {
    expect(policy.submitSome(as('owner', 'applicant'))).toBe(true);
    expect(policy.submitSome(as('r', 'registrar', 'admin'))).toBe(false);
  });

  it('lets only an applicant owner submit', () => {
    expect(policy.submit(as('owner', 'applicant'), draft)).toBe(true);
    expect(policy.submit(as('owner', 'admin'), draft)).toBe(false);
    expect(policy.submit(as('a', 'admin', 'applicant'), draft)).toBe(false);
  });

  it('lets staff review any application but their own', () => {
    for (const staff of ['registrar', 'admin'] as const) {
      expect(policy.changeStatus(as('s', staff), submitted)).toBe(true);
      expect(policy.changeStatus(as('owner', staff, 'applicant'), submitted)).toBe(false);
    }
    expect(policy.changeStatus(as('owner', 'applicant'), submitted)).toBe(false);
  });
});

describe('ApplicationDocumentPolicy attach', () => {
  const policy = new ApplicationDocumentPolicy();

  it('adds documents to your own draft only', () => {
    expect(policy.attach(as('owner', 'applicant'), draft)).toBe(true);
    expect(policy.attach(as('owner', 'applicant'), submitted)).toBe(false);
    expect(policy.attach(as('other', 'applicant'), draft)).toBe(false);
    expect(policy.attach(as('a', 'admin'), draft)).toBe(false);
  });
});
