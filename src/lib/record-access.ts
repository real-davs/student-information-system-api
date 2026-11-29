import { role } from "./enums/role.js";
import { hasRole } from "../users/has-role.js";
import type { User } from "../users/users.schema.js";

/** What the policies need to know about a record. Never part of a response. */
export type RecordAccess = {
  /** The user whose applicant profile the record belongs to. */
  ownerId: string;
  /**
   * Whether the owner may still change it: an application or its document while
   * the application is a draft, a profile while no application has left draft.
   */
  open: boolean;
};

/** A record together with its access facts. */
export type Guarded<T> = { record: T; access: RecordAccess };

export const isAdmin = (user: User | null) => hasRole(user, role.Admin);

export const isApplicant = (user: User | null) => hasRole(user, role.Applicant);

/** Staff who read everyone's records. */
export const isStaff = (user: User | null) =>
  isAdmin(user) || hasRole(user, role.Registrar);

export const ownsAsApplicant = (user: User | null, access: RecordAccess) =>
  isApplicant(user) && user?.id === access.ownerId;

export const canView = (user: User | null, access: RecordAccess) =>
  isStaff(user) || ownsAsApplicant(user, access);

export const canChange = (user: User | null, access: RecordAccess) =>
  isAdmin(user) || (access.open && ownsAsApplicant(user, access));

/** Whose records a list may include: `undefined` means everyone's. */
export const listScope = (user: User) => (isStaff(user) ? undefined : user.id);
