import { Injectable, Logger } from '@nestjs/common';
import { Mailer, type Mailable } from '@nestjs/mail';
import { defined } from '../../lib/utils.js';
import {
  type RequirementReminder,
  RequirementRemindersRepository,
} from './requirement-reminders.repository.js';

const BATCH = 100;

type ReminderMailData = Pick<RequirementReminder, 'name' | 'items'>;

@Injectable()
export class RequirementReminderMail implements Mailable<ReminderMailData> {
  render(context: ReminderMailData) {
    return {
      subject: 'Requirements you still need to submit',
      template: 'requirement-reminder',
      context,
    };
  }
}

@Injectable()
export class RequirementRemindersService {
  private readonly logger = new Logger(RequirementRemindersService.name);

  constructor(
    private readonly mailer: Mailer,
    private readonly requirementRemindersRepository: RequirementRemindersRepository,
  ) {}

  /**
   * Emails every student who is missing something, one at a time. A failed email
   * is logged and the rest still go out. Returns how many were sent.
   */
  async sendAll(): Promise<number> {
    let sent = 0;
    let after: string | null = null;

    for (;;) {
      // One batch, then one email, at a time: the mail server isn't flooded.
      // oxlint-disable-next-line no-await-in-loop
      const batch: RequirementReminder[] = await this.requirementRemindersRepository.findNext(
        after,
        BATCH,
      );
      for (const reminder of batch) {
        // oxlint-disable-next-line no-await-in-loop
        if (await this.send(reminder)) sent++;
      }
      if (batch.length < BATCH) return sent;
      after = defined(batch.at(-1)).studentId;
    }
  }

  private async send({ studentId, email, name, items }: RequirementReminder): Promise<boolean> {
    // Their last item was handed in between the two reads.
    if (items.length === 0) return false;

    try {
      await this.mailer.send(RequirementReminderMail, { to: email, data: { name, items } });
      return true;
    } catch (error) {
      this.logger.error(`Couldn't email student ${studentId} a requirement reminder.`, error);
      return false;
    }
  }
}
