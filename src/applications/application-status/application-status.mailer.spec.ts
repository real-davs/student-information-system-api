import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileTemplateEngine, InMemoryMailTransport, MailModule } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { join } from 'node:path';
import { ApplicationsRepository } from '../applications.repository.js';
import {
  ApplicationAdmittedMail,
  ApplicationRejectedMail,
  ApplicationStatusMailer,
  ApplicationSubmittedMail,
  ApplicationUnderReviewMail,
  ApplicationWaitlistedMail,
} from './application-status.mailer.js';

describe('ApplicationStatusMailer', () => {
  const repository = { findMailDetails: vi.fn() };
  let mailbox: InMemoryMailTransport;
  let mailer: ApplicationStatusMailer;

  beforeEach(async () => {
    vi.restoreAllMocks();
    repository.findMailDetails.mockReset().mockResolvedValue({
      email: 'ada@example.com',
      course: 'Arts & Letters',
      intakeSchoolYear: 2027,
    });
    mailbox = new InMemoryMailTransport();
    const moduleRef = await Test.createTestingModule({
      imports: [
        // The real templates, so a missing one or a mistyped variable shows up here.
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
        ApplicationStatusMailer,
        { provide: ApplicationsRepository, useValue: repository },
        { provide: ConfigService, useValue: { getOrThrow: () => 'https://admission.example.com' } },
      ],
    }).compile();

    mailer = moduleRef.get(ApplicationStatusMailer);
  });

  it.each([
    [
      'submitted',
      () => mailer.submitted('a1'),
      ApplicationSubmittedMail,
      'We received your application',
      ['when its review starts'],
    ],
    [
      'under review',
      () => mailer.reviewStarted('a1'),
      ApplicationUnderReviewMail,
      'Your application is under review',
      ['once there is a decision'],
    ],
    [
      'waitlisted',
      () => mailer.decided('a1', 'waitlisted', null),
      ApplicationWaitlistedMail,
      'Your application is on the waitlist',
      ['once there is a final decision'],
    ],
    [
      'admitted',
      () => mailer.decided('a1', 'admitted', '2027-00001'),
      ApplicationAdmittedMail,
      'Congratulations, you have been admitted',
      ['2027-00001', 'now a student account'],
    ],
    [
      'rejected',
      () => mailer.decided('a1', 'rejected', null),
      ApplicationRejectedMail,
      'A decision on your application',
      ['was not accepted', "registrar's office"],
    ],
  ] as const)('sends the %s email', async (_status, send, mail, subject, words) => {
    send();

    const sent = await vi.waitFor(() => mailbox.assertSent({ to: 'ada@example.com', mail }));
    expect(sent.subject).toBe(subject);
    expect(sent.link().href).toBe('https://admission.example.com/applications/a1');
    for (const text of ['Arts &amp; Letters', '2027–2028', ...words]) {
      expect(sent.html).toContain(text);
    }
    expect(sent.html).not.toContain('{{');
  });

  it.each([
    ['delivery', () => vi.spyOn(mailbox, 'send').mockRejectedValue(new Error('SMTP down'))],
    ['lookup', () => repository.findMailDetails.mockRejectedValue(new Error('Database down'))],
  ])('logs a failed %s instead of throwing', async (_step, fail) => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    fail();

    expect(() => mailer.submitted('a1')).not.toThrow();
    await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
    expect(logged.mock.calls[0]?.[0]).toContain('a1');
  });
});
