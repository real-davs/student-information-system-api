import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer, type Mailable } from '@nestjs/mail';
import {
  applicationDecision,
  type ApplicationDecisionEnum,
} from '../../lib/enums/application-decision.js';
import { defined } from '../../lib/utils.js';
import { ApplicationsRepository } from '../applications.repository.js';

type ApplicationMailData = {
  course: string;
  /** "2027–2028". */
  schoolYear: string;
  /** The application, in the admission portal. */
  url: string;
};

type AdmittedMailData = ApplicationMailData & { studentNumber: string };

@Injectable()
export class ApplicationSubmittedMail implements Mailable<ApplicationMailData> {
  render(context: ApplicationMailData) {
    return {
      subject: 'We received your application',
      template: 'application-submitted',
      context,
    };
  }
}

@Injectable()
export class ApplicationUnderReviewMail implements Mailable<ApplicationMailData> {
  render(context: ApplicationMailData) {
    return {
      subject: 'Your application is under review',
      template: 'application-under-review',
      context,
    };
  }
}

@Injectable()
export class ApplicationWaitlistedMail implements Mailable<ApplicationMailData> {
  render(context: ApplicationMailData) {
    return {
      subject: 'Your application is on the waitlist',
      template: 'application-waitlisted',
      context,
    };
  }
}

@Injectable()
export class ApplicationAdmittedMail implements Mailable<AdmittedMailData> {
  render(context: AdmittedMailData) {
    return {
      subject: 'Congratulations, you have been admitted',
      template: 'application-admitted',
      context,
    };
  }
}

/** Generic: the registrar's reason stays internal, so it's never passed here. */
@Injectable()
export class ApplicationRejectedMail implements Mailable<ApplicationMailData> {
  render(context: ApplicationMailData) {
    return {
      subject: 'A decision on your application',
      template: 'application-rejected',
      context,
    };
  }
}

/**
 * Tells an applicant, at their account's email, that their application's status changed.
 * Called after the change commits, so a rolled-back change sends nothing. It runs in the
 * background: a failed lookup or delivery is logged and never fails the request that
 * made the change.
 */
@Injectable()
export class ApplicationStatusMailer {
  private readonly logger = new Logger(ApplicationStatusMailer.name);
  private readonly portalUrl: string;

  constructor(
    private readonly mailer: Mailer,
    private readonly applicationsRepository: ApplicationsRepository,
    config: ConfigService,
  ) {
    this.portalUrl = config.getOrThrow<string>('app.admissionPortalUrl');
  }

  submitted(applicationId: string): void {
    this.inBackground(applicationId, (to, data) =>
      this.mailer.send(ApplicationSubmittedMail, { to, data }),
    );
  }

  reviewStarted(applicationId: string): void {
    this.inBackground(applicationId, (to, data) =>
      this.mailer.send(ApplicationUnderReviewMail, { to, data }),
    );
  }

  /** `studentNumber` is the new student's, on an admission. */
  decided(
    applicationId: string,
    decision: ApplicationDecisionEnum,
    studentNumber: string | null,
  ): void {
    this.inBackground(applicationId, (to, data) => {
      if (decision === applicationDecision.Waitlisted) {
        return this.mailer.send(ApplicationWaitlistedMail, { to, data });
      }
      if (decision === applicationDecision.Rejected) {
        return this.mailer.send(ApplicationRejectedMail, { to, data });
      }

      return this.mailer.send(ApplicationAdmittedMail, {
        to,
        data: { ...data, studentNumber: defined(studentNumber) },
      });
    });
  }

  private inBackground(
    applicationId: string,
    send: (to: string, data: ApplicationMailData) => Promise<unknown>,
  ): void {
    this.load(applicationId)
      .then(({ email, data }) => send(email, data))
      .catch((error: unknown) => {
        this.logger.error(
          `Couldn't email the applicant about the status of application ${applicationId}.`,
          error,
        );
      });
  }

  private async load(applicationId: string): Promise<{ email: string; data: ApplicationMailData }> {
    const { email, course, intakeSchoolYear } = defined(
      await this.applicationsRepository.findMailDetails(applicationId),
    );

    return {
      email,
      data: {
        course,
        schoolYear: `${intakeSchoolYear}–${intakeSchoolYear + 1}`,
        url: new URL(`/applications/${applicationId}`, this.portalUrl).href,
      },
    };
  }
}
