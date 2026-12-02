import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnOneInstance } from '@nestjs/locks';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { RequirementRemindersService } from './requirement-reminders.service.js';

export const REQUIREMENT_REMINDERS_JOB = 'requirement-reminders';

/**
 * Schedules the reminders. Registered here rather than with `@Cron()`, which reads
 * its arguments on import, before `.env` is loaded.
 */
@Injectable()
export class RequirementRemindersJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(RequirementRemindersJob.name);

  constructor(
    private readonly requirementRemindersService: RequirementRemindersService,
    private readonly scheduler: SchedulerRegistry,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    const job = CronJob.from({
      cronTime: this.config.getOrThrow<string>('enrollment.requirementReminderCron'),
      timeZone: this.config.getOrThrow<string>('app.timezone'),
      // Shutdown waits for a run in progress, and a run never overlaps the last one.
      waitForCompletion: true,
      onTick: () => this.run(),
      errorHandler: (error) => {
        this.logger.error('The requirement reminders failed.', error);
      },
    });

    // The scheduler stops registered jobs on shutdown.
    this.scheduler.addCronJob(REQUIREMENT_REMINDERS_JOB, job);
    job.start();
  }

  /** On the other instances, this resolves without sending anything. */
  @OnOneInstance({ key: 'requirements:remind' })
  async run(): Promise<void> {
    const sent = await this.requirementRemindersService.sendAll();
    this.logger.log(`Sent ${sent} requirement reminder(s).`);
  }
}
