import { Logger } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { FileTemplateEngine, InMemoryMailTransport, MailModule } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { join } from 'node:path';
import { seedRequirement, seedStudent, seedStudentRequirement } from '../../../tests/helpers/seed.js';
import { createTestDatabase } from '../../../tests/helpers/test-database.js';
import { students } from '../../database/schemas/students/student.js';
import { users } from '../../database/schemas/users/user.js';
import { RequirementRemindersRepository } from './requirement-reminders.repository.js';
import { RequirementReminderMail, RequirementRemindersService } from './requirement-reminders.service.js';

describe('RequirementRemindersService', () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let database: typeof testDatabase.database;
  let mailbox: InMemoryMailTransport;
  let repository: RequirementRemindersRepository;
  let service: RequirementRemindersService;
  let requirementId: string;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    ({ database } = testDatabase);
  });

  beforeEach(async () => {
    await testDatabase.clear();
    requirementId = await seedRequirement(database, 'FORM_137', { name: 'Form 137 & card' });
    mailbox = new InMemoryMailTransport();
    const moduleRef = await Test.createTestingModule({
      imports: [
        // The real templates, so a mistyped variable shows up here.
        MailModule.forRoot({
          transport: mailbox,
          from: 'sis@example.com',
          retry: false,
          templates: new FileTemplateEngine({
            dir: join(import.meta.dirname, '../../mail/templates'),
            layout: 'layout',
          }),
        }),
      ],
      providers: [
        RequirementRemindersService,
        RequirementRemindersRepository,
        { provide: getDrizzleToken(), useValue: database },
      ],
    }).compile();
    repository = moduleRef.get(RequirementRemindersRepository);
    service = moduleRef.get(RequirementRemindersService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  const owing = async (status: 'pending' | 'rejected' = 'pending') => {
    const student = await seedStudent(database);
    await seedStudentRequirement(database, student.id, requirementId, status);
    return { ...student, email: `${student.userId}@example.com` };
  };

  it('lists what the student owes, and marks a rejected copy', async () => {
    const { id, email } = await owing('rejected');
    await seedStudentRequirement(database, id, await seedRequirement(database, 'MEDICAL'));
    await seedStudentRequirement(database, id, await seedRequirement(database, 'DONE'), 'approved');
    await seedStudentRequirement(
      database,
      id,
      await seedRequirement(database, 'INACTIVE', { deactivatedAt: new Date() }),
    );

    await expect(service.sendAll()).resolves.toBe(1);

    const mail = mailbox.assertSent({ to: email, mail: RequirementReminderMail });
    expect(mail.subject).toBe('Requirements you still need to submit');
    const html = mail.html ?? '';
    expect(html).toContain('Form 137 &amp; card (your earlier copy was not accepted)');
    expect(html).toContain('<li>Name of MEDICAL</li>');
    expect(html).not.toContain('Name of DONE');
    expect(html).not.toContain('Name of INACTIVE');
    expect(html).not.toContain('{{');
  });

  it('skips students who owe nothing that counts', async () => {
    for (const status of ['submitted', 'approved', 'waived'] as const) {
      await seedStudentRequirement(database, (await seedStudent(database)).id, requirementId, status);
    }
    for (const [code, item] of [
      ['OPTIONAL', { isRequired: false }],
      ['INACTIVE', { deactivatedAt: new Date() }],
      ['DELETED', { deletedAt: new Date() }],
    ] as const) {
      await seedStudentRequirement(
        database,
        (await seedStudent(database)).id,
        await seedRequirement(database, code, item),
      );
    }
    await seedStudent(database); // No rows at all.

    await expect(service.sendAll()).resolves.toBe(0);
    expect(mailbox.mails).toEqual([]);
  });

  it('skips students who are not active, or whose account is deactivated', async () => {
    const left = await owing();
    const deactivated = await owing();
    const active = await owing();
    await database.update(students).set({ status: 'inactive' }).where(eq(students.id, left.id));
    await database.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, deactivated.userId));

    await expect(service.sendAll()).resolves.toBe(1);
    expect(mailbox.mails.map(({ to }) => to[0]?.address)).toEqual([active.email]);
  });

  it('logs a failed email and still sends the rest', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const ids = [(await owing()).id, (await owing()).id].toSorted();
    mailbox.failNext(new Error('Refused'));

    await expect(service.sendAll()).resolves.toBe(1);
    expect(mailbox.mails).toHaveLength(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining(ids[0] ?? ''), expect.anything());
  });

  it('pages through the students in order', async () => {
    const ids = [(await owing()).id, (await owing()).id, (await owing()).id].toSorted();

    const first = await repository.findNext(null, 2);
    expect(first.map(({ studentId }) => studentId)).toEqual(ids.slice(0, 2));
    const rest = await repository.findNext(ids[1] ?? null, 2);
    expect(rest.map(({ studentId }) => studentId)).toEqual(ids.slice(2));
  });

  it('goes on to the next batch after a full one', async () => {
    const reminder = { email: 'a@example.com', name: 'Ada', items: [{ name: 'X', rejected: false }] };
    const batch = Array.from({ length: 100 }, (_, i) => ({ ...reminder, studentId: `s${i}` }));
    const findNext = vi
      .spyOn(repository, 'findNext')
      .mockResolvedValueOnce(batch)
      .mockResolvedValueOnce([{ ...reminder, studentId: 'last' }]);

    await expect(service.sendAll()).resolves.toBe(101);
    expect(findNext.mock.calls).toEqual([
      [null, 100],
      ['s99', 100],
    ]);
  });
});
