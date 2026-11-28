import type { RoleEnum } from "../lib/enums/role.js";
import type { User } from "./users.schema.js";

/** `false` for a guest. */
export const hasRole = (user: User | null, wanted: RoleEnum): boolean =>
  user?.roles.includes(wanted) ?? false;
