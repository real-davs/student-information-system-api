import type {
  DepartmentTreeNode,
  DepartmentTreeTeacher,
} from './entities/department-tree.entity.js';
import { teacherPosition, type TeacherPositionEnum } from '../lib/enums/teacher-position.js';

/** The tree's group order: positions as the enum lists them, then regular faculty. */
const groupOrder: (TeacherPositionEnum | null)[] = [...Object.values(teacherPosition), null];

type Department = Pick<DepartmentTreeNode, 'id' | 'code' | 'name'>;
type Member = DepartmentTreeTeacher & {
  departmentId: string;
  position: TeacherPositionEnum | null;
};

/**
 * Groups each department's teachers by position. Departments and teachers keep
 * the order they come in; empty groups are left out.
 */
export const buildDepartmentTree = (
  departments: Department[],
  members: Member[],
): DepartmentTreeNode[] =>
  departments.map((department) => {
    const own = members.filter((member) => member.departmentId === department.id);

    return {
      ...department,
      groups: groupOrder
        .map((position) => ({
          position,
          teachers: own
            .filter((member) => member.position === position)
            .map(({ id, userId, name, employeeNumber }) => ({ id, userId, name, employeeNumber })),
        }))
        .filter((group) => group.teachers.length > 0),
    };
  });
