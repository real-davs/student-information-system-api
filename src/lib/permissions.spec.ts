import type { User } from '../users/entities/user.entity.js';
import type { RoleEnum } from './enums/role.js';
import { can, permissions, permissionsOf } from './permissions.js';

/** Written out by resource, so a change to a role's access shows up here. */
const grants = (byResource: Record<string, string>) =>
  Object.entries(byResource)
    .flatMap(([resource, abilities]) => abilities.split(' ').map((ability) => `${resource}.${ability}`))
    .toSorted();

const expected: Record<RoleEnum, string[]> = {
  applicant: grants({
    applicants: 'viewOwn createOwn updateOwn',
    applications: 'viewOwn createOwn updateOwn submitOwn',
    applicationDocuments: 'viewOwn createOwn deleteOwn replaceOwn',
    courses: 'viewActive',
  }),
  registrar: grants({
    departments: 'view create update delete restore activate deactivate assignHead',
    applicants: 'view',
    applications: 'view create startReview',
    applicationDocuments: 'view create verify',
    evaluationNotes: 'view create',
    applicationDecisions: 'view create',
    courses: 'view create update delete restore activate deactivate',
    subjects: 'view create update delete restore activate deactivate',
    curricula: 'view create update delete propose returnToDraft publish',
    curriculumSubjects: 'view create update delete',
    terms: 'view create update delete current',
    sections: 'view create update delete restore assignTeacher',
    students: 'view update changeCurriculum consent',
    requirements: 'view create update delete restore activate deactivate',
    studentRequirements: 'view sync upload review',
    enrollmentStatus: 'view',
    teachers: 'view create update delete restore activate deactivate',
    enrollments: 'view create update drop',
    loadOverrides: 'view create update',
    grades: 'view unlock',
    attendance: 'view',
    auditLog: 'view',
  }),
  teacher: grants({
    departments: 'view',
    courses: 'view',
    subjects: 'view',
    curricula: 'view',
    curriculumSubjects: 'view',
    teachers: 'viewOwn',
    enrollments: 'viewTaught',
    grades: 'view create update submit',
    attendance: 'view record',
    classAnnouncements: 'view create update delete restore',
  }),
  student: grants({
    curricula: 'viewOwn',
    students: 'viewOwn updateOwn',
    studentRequirements: 'viewOwn',
    enrollmentStatus: 'viewOwn',
    enrollments: 'viewOwn',
    grades: 'viewOwn',
    attendance: 'viewOwn',
    classAnnouncements: 'view',
  }),
  admin: grants({
    departments: 'forceDelete',
    applicants: 'view update delete restore forceDelete',
    applications: 'view update startReview delete restore forceDelete',
    applicationDocuments: 'view delete restore forceDelete',
    courses: 'forceDelete',
    subjects: 'forceDelete',
    sections: 'forceDelete',
    requirements: 'forceDelete',
    teachers: 'view create update delete restore activate deactivate forceDelete',
    users: 'view create update assignRole activate deactivate',
    auditLog: 'view',
  }),
};

describe('permissions', () => {
  it.each(Object.entries(expected) as [RoleEnum, string[]][])('pins what %s may do', (held, list) => {
    expect(permissionsOf([held])).toEqual(list);
  });

  it("names every role's permissions once", () => {
    expect(permissions).toEqual([...new Set(Object.values(expected).flat())].toSorted());
  });

  it('never shows applicants notes or decisions', () => {
    expect(
      permissionsOf(['applicant']).filter((name) => /^(evaluationNotes|applicationDecisions)\./.test(name)),
    ).toEqual([]);
  });

  it('gives a user with several roles the union, without repeats', () => {
    expect(permissionsOf(['teacher', 'student'])).toEqual(
      [...new Set([...expected.teacher, ...expected.student])].toSorted(),
    );
  });

  it("checks one of the user's permissions", () => {
    const user = { roles: ['registrar'] } as User;

    expect(can(user, 'applications.startReview')).toBe(true);
    expect(can(user, 'users.view')).toBe(false);
  });

  it('gives a guest, and a user with no roles, nothing', () => {
    expect(can(null, 'courses.view')).toBe(false);
    expect(permissionsOf([])).toEqual([]);
  });
});
