import { join } from 'node:path';
import { readRouteRules, type RouteRules } from '../../tests/helpers/rule-codes.js';
import { defined } from '../lib/utils.js';

// Codes a shared helper can throw, but never with this route's arguments.
const UNREACHABLE: Record<string, string[]> = {
  // They pass `requireOpen: false`.
  'ApplicationDocumentsController.verify': ['ApplicationNotDraft'],
  'ApplicationDocumentsController.restore': ['ApplicationNotDraft'],
  'ApplicationDocumentsController.forceDelete': ['ApplicationNotDraft'],
  // requireStatus(…, 'draft')
  'CurriculaController.propose': ['CurriculumNotProposed'],
  // requireStatus(…, 'proposed')
  'CurriculaController.returnToDraft': ['CurriculumNotDraft'],
  'CurriculaController.publish': ['CurriculumNotDraft'],
};

describe('rule codes in the OpenAPI document', () => {
  let routes: RouteRules[];

  beforeAll(() => {
    routes = readRouteRules(join(import.meta.dirname, '../../tsconfig.build.json'));
  }, 60_000);

  it('reads the codes a route reaches through its service, repository and helpers', () => {
    const submit = defined(routes.find(({ name }) => name === 'ApplicationsController.submit'));

    expect([...submit.thrown].toSorted()).toEqual([
      'ApplicantProfileMissing',
      'ApplicationNotDraft',
      'RecordDeactivated',
    ]);
  });

  it('declares exactly the codes each route can throw', () => {
    const problems = routes.flatMap(({ name, declared, thrown }) => {
      const unreachable = UNREACHABLE[name] ?? [];
      return [
        ...[...thrown]
          .filter((code) => !declared.has(code) && !unreachable.includes(code))
          .map((code) => `${name} throws ${code} without declaring it`),
        ...[...declared].filter((code) => !thrown.has(code)).map((code) => `${name} declares ${code}, never thrown`),
      ];
    });

    expect(problems).toEqual([]);
  });

  it('declares a plain conflict on exactly the routes that can throw one', () => {
    const problems = routes
      .filter(({ declaresConflict, exceptions }) => declaresConflict !== exceptions.has('ConflictException'))
      .map(({ name }) => name);

    expect(problems).toEqual([]);
  });

  it('lists only exceptions that are still needed', () => {
    const byName = new Map(routes.map((route) => [route.name, route]));
    const stale = Object.entries(UNREACHABLE).flatMap(([name, codes]) =>
      codes
        .filter((code) => !byName.get(name)?.thrown.has(code) || byName.get(name)?.declared.has(code))
        .map((code) => `${name}: ${code}`),
    );

    expect(stale).toEqual([]);
  });
});
