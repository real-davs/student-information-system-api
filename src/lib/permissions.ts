import type { User } from '../users/entities/user.entity.js';
import { role, type RoleEnum } from './enums/role.js';

type Grants = Partial<Record<RoleEnum, readonly string[]>>;

/**
 * What each role may do, by resource, laid out like the tables in
 * docs/features/access-control.md. A role's access changes here and nowhere else.
 *
 * An ability ending in `Own` reaches only the caller's own records, which the
 * policies check. Resources that aren't built yet are listed too, so their
 * modules only have to ask.
 */
const matrix = {
  departments: {
    registrar: [
      'view',
      'create',
      'update',
      'delete',
      'restore',
      'activate',
      'deactivate',
      'assignHead',
    ],
    teacher: ['view'],
    admin: ['forceDelete'],
  },
  applicants: {
    applicant: ['viewOwn', 'createOwn', 'updateOwn'],
    registrar: ['view'],
    admin: ['view', 'update', 'delete', 'restore', 'forceDelete'],
  },
  applications: {
    applicant: ['viewOwn', 'createOwn', 'updateOwn', 'submitOwn'],
    registrar: ['view', 'create', 'startReview'],
    admin: ['view', 'update', 'startReview', 'delete', 'restore', 'forceDelete'],
  },
  applicationDocuments: {
    // No update: a replacement is a new document, and remarks belong to the verifier.
    applicant: ['viewOwn', 'createOwn', 'deleteOwn', 'replaceOwn'],
    registrar: ['view', 'create', 'verify'],
    admin: ['view', 'delete', 'restore', 'forceDelete'],
  },
  evaluationNotes: {
    registrar: ['view', 'create'],
  },
  applicationDecisions: {
    registrar: ['view', 'create'],
  },
  courses: {
    applicant: ['viewActive'],
    registrar: ['view', 'create', 'update', 'delete', 'restore', 'activate', 'deactivate'],
    teacher: ['view'],
    admin: ['forceDelete'],
  },
  subjects: {
    registrar: ['view', 'create', 'update', 'delete', 'restore', 'activate', 'deactivate'],
    teacher: ['view'],
    admin: ['forceDelete'],
  },
  curricula: {
    registrar: ['view', 'create', 'update', 'delete', 'propose', 'returnToDraft', 'publish'],
    teacher: ['view'],
    student: ['viewOwn'],
  },
  curriculumSubjects: {
    registrar: ['view', 'create', 'update', 'delete'],
    teacher: ['view'],
  },
  terms: {
    registrar: ['view', 'create', 'update', 'delete', 'current'],
  },
  sections: {
    registrar: ['view', 'create', 'update', 'delete', 'restore', 'assignTeacher'],
    admin: ['forceDelete'],
  },
  students: {
    registrar: ['view', 'update', 'changeCurriculum', 'consent'],
    student: ['viewOwn', 'updateOwn'],
  },
  requirements: {
    registrar: ['view', 'create', 'update', 'delete', 'restore', 'activate', 'deactivate'],
    admin: ['forceDelete'],
  },
  studentRequirements: {
    registrar: ['view', 'sync', 'upload', 'review'],
    student: ['viewOwn'],
  },
  enrollmentStatus: {
    registrar: ['view'],
    student: ['viewOwn'],
  },
  teachers: {
    registrar: ['view', 'create', 'update', 'delete', 'restore', 'activate', 'deactivate'],
    teacher: ['viewOwn'],
    admin: [
      'view',
      'create',
      'update',
      'delete',
      'restore',
      'activate',
      'deactivate',
      'forceDelete',
    ],
  },
  // `viewTaught` reaches only the students enrolled in the caller's own sections.
  enrollments: {
    registrar: ['view', 'create', 'update', 'drop'],
    teacher: ['viewTaught'],
    student: ['viewOwn'],
  },
  loadOverrides: {
    registrar: ['view', 'create', 'update'],
  },
  // A teacher's grades, attendance and announcements are for their own sections,
  // and a student's announcements for theirs: those policies check the record.
  grades: {
    registrar: ['view', 'unlock'],
    teacher: ['view', 'create', 'update', 'submit'],
    student: ['viewOwn'],
  },
  attendance: {
    registrar: ['view'],
    teacher: ['view', 'record'],
    student: ['viewOwn'],
  },
  classAnnouncements: {
    teacher: ['view', 'create', 'update', 'delete', 'restore'],
    student: ['view'],
  },
  users: {
    admin: ['view', 'create', 'update', 'assignRole', 'activate', 'deactivate'],
  },
  auditLog: {
    registrar: ['view'],
    admin: ['view'],
  },
} as const satisfies Record<string, Grants>;

type Matrix = typeof matrix;

type AbilityOf<G> = Extract<G[keyof G], readonly string[]>[number];

/** `{resource}.{ability}`, only for pairs some role has. */
export type Permission = {
  [Resource in keyof Matrix]: `${Resource}.${AbilityOf<Matrix[Resource]>}`;
}[keyof Matrix];

const grantsOf = (wanted: RoleEnum): Permission[] =>
  Object.entries(matrix).flatMap(([resource, grants]: [string, Grants]) =>
    // The keys and values come from the matrix, which is what Permission is made of.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    (grants[wanted] ?? []).map((ability) => `${resource}.${ability}` as Permission),
  );

const byRole = new Map<RoleEnum, ReadonlySet<Permission>>(
  Object.values(role).map((held) => [held, new Set(grantsOf(held))]),
);

/** Every permission some role has, sorted. */
export const permissions: Permission[] = [
  ...new Set(Object.values(role).flatMap(grantsOf)),
].toSorted();

/** What a user with these roles may do: the union, sorted. */
export const permissionsOf = (roles: readonly RoleEnum[]): Permission[] =>
  permissions.filter((permission) => roles.some((held) => byRole.get(held)?.has(permission)));

/** `false` for a guest. */
export const can = (user: User | null, permission: Permission): boolean =>
  user?.roles.some((held) => byRole.get(held)?.has(permission)) ?? false;
