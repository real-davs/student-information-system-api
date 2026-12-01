import z from 'zod';
import { teacherPosition } from '../../lib/enums/teacher-position.js';

export const departmentTreeTeacher = z
  .object({ id: z.uuid(), userId: z.uuid(), name: z.string(), employeeNumber: z.string() })
  .meta({ id: 'DepartmentTreeTeacher' });

export type DepartmentTreeTeacher = z.infer<typeof departmentTreeTeacher>;

export const departmentTreeNode = z
  .object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    /** Positions in their order, then regular faculty (null). Empty groups are left out. */
    groups: z.array(
      z.object({
        position: z.enum(teacherPosition).nullable(),
        teachers: z.array(departmentTreeTeacher),
      }),
    ),
  })
  .meta({ id: 'DepartmentTreeNode' });

export type DepartmentTreeNode = z.infer<typeof departmentTreeNode>;
