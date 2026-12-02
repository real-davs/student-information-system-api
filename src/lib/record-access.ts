import type { User } from '../users/entities/user.entity.js';
import { can } from './permissions.js';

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

/** The resources whose records have an owner. */
export type OwnedResource = 'applicants' | 'applications' | 'applicationDocuments';

export const owns = (user: User | null, access: Pick<RecordAccess, 'ownerId'>) =>
  user?.id === access.ownerId;

/**
 * The actions that also come as an `Own` permission. Only admins delete
 * applicant profiles and applications, so their `delete` isn't here, and
 * documents are never updated.
 */
export type OwnableAction =
  | `${OwnedResource}.view`
  | `${Exclude<OwnedResource, 'applicationDocuments'>}.update`
  | 'applicationDocuments.delete';

/** Whether the caller may do it to some record: anyone's, or their own. */
export const canSome = (user: User | null, action: OwnableAction) =>
  can(user, action) || can(user, `${action}Own`);

export const canView = (user: User | null, resource: OwnedResource, access: RecordAccess) =>
  can(user, `${resource}.view`) || (owns(user, access) && can(user, `${resource}.viewOwn`));

/** On their own record, only while it's open. */
export const canChange = (
  user: User | null,
  action: Exclude<OwnableAction, `${string}.view`>,
  access: RecordAccess,
) => can(user, action) || (access.open && owns(user, access) && can(user, `${action}Own`));

/** Whose records a list may include: `undefined` means everyone's. */
export const listScope = (user: User, resource: OwnedResource) =>
  can(user, `${resource}.view`) ? undefined : user.id;
