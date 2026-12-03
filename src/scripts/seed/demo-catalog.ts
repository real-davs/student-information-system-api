import { requisiteType, type RequisiteTypeEnum } from '../../lib/enums/requisite-type.js';
import { subjectCategory, type SubjectCategoryEnum } from '../../lib/enums/subject-category.js';
import { termKind, type TermKindEnum } from '../../lib/enums/term-kind.js';
import { yearLevel, type YearLevelEnum } from '../../lib/enums/year-level.js';

/** Shared by every demo login. Sign-in has no minimum length; sign-up does. */
export const DEMO_PASSWORD = 'password';

export const demoEmail = (name: string) => `${name}@college.test`;

export const SCHOOL_YEAR = 2026;
export const TERM = termKind.First;
export const DEMO_DEPARTMENT = 'DIT';
export const COURSE = { code: 'BSCS', name: 'Bachelor of Science in Computer Science' };

type DemoSubject = {
  code: string;
  title: string;
  lectureUnits: number;
  laboratoryUnits: number;
  countsTowardLoad: boolean;
  yearLevel: YearLevelEnum;
  term: TermKindEnum;
  category: SubjectCategoryEnum;
};

const subject = (
  code: string,
  title: string,
  [lectureUnits, laboratoryUnits]: [number, number],
  year: YearLevelEnum,
  term: TermKindEnum,
  category: SubjectCategoryEnum,
  countsTowardLoad = true,
): DemoSubject => ({
  code,
  title,
  lectureUnits,
  laboratoryUnits,
  countsTowardLoad,
  yearLevel: year,
  term,
  category,
});

const { GeneralEducation, Major } = subjectCategory;
const { First, Second } = yearLevel;

/** Placeholders for development, not the college's official curriculum. */
export const demoSubjects: DemoSubject[] = [
  subject('GE 101', 'Understanding the Self', [3, 0], First, termKind.First, GeneralEducation),
  subject(
    'GE 102',
    'Mathematics in the Modern World',
    [3, 0],
    First,
    termKind.First,
    GeneralEducation,
  ),
  subject('CS 111', 'Introduction to Computing', [2, 1], First, termKind.First, Major),
  subject('CS 112', 'Computer Programming 1', [2, 1], First, termKind.First, Major),
  subject('PE 101', 'Physical Fitness', [2, 0], First, termKind.First, GeneralEducation, false),
  subject(
    'NSTP 101',
    'National Service Training Program 1',
    [3, 0],
    First,
    termKind.First,
    GeneralEducation,
    false,
  ),
  subject('GE 103', 'Purposive Communication', [3, 0], First, termKind.Second, GeneralEducation),
  subject(
    'GE 104',
    'Readings in Philippine History',
    [3, 0],
    First,
    termKind.Second,
    GeneralEducation,
  ),
  subject('CS 121', 'Computer Programming 2', [2, 1], First, termKind.Second, Major),
  subject('CS 122', 'Discrete Structures 1', [3, 0], First, termKind.Second, Major),
  subject('PE 102', 'Rhythmic Activities', [2, 0], First, termKind.Second, GeneralEducation, false),
  subject(
    'NSTP 102',
    'National Service Training Program 2',
    [3, 0],
    First,
    termKind.Second,
    GeneralEducation,
    false,
  ),
  subject(
    'GE 105',
    'Science, Technology, and Society',
    [3, 0],
    Second,
    termKind.First,
    GeneralEducation,
  ),
  subject('CS 211', 'Data Structures and Algorithms', [2, 1], Second, termKind.First, Major),
  subject('CS 212', 'Object-Oriented Programming', [2, 1], Second, termKind.First, Major),
  subject('CS 213', 'Discrete Structures 2', [3, 0], Second, termKind.First, Major),
];

/** The subject, the subject it requires, and how. */
export const demoRequisites: [string, string, RequisiteTypeEnum][] = [
  ['CS 112', 'CS 111', requisiteType.Corequisite],
  ['CS 121', 'CS 112', requisiteType.Prerequisite],
  ['CS 122', 'GE 102', requisiteType.Prerequisite],
  ['PE 102', 'PE 101', requisiteType.Prerequisite],
  ['NSTP 102', 'NSTP 101', requisiteType.Prerequisite],
  ['CS 211', 'CS 121', requisiteType.Prerequisite],
  ['CS 212', 'CS 121', requisiteType.Prerequisite],
  ['CS 213', 'CS 122', requisiteType.Prerequisite],
];
