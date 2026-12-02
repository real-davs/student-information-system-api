import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InMemoryLockStore, LocksModule, LocksStorage } from '@nestjs/locks';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test, type TestingModule } from '@nestjs/testing';
import { REQUIREMENT_REMINDERS_JOB, RequirementRemindersJob } from './requirement-reminders.job.js';
import { RequirementRemindersService } from './requirement-reminders.service.js';

describe('RequirementRemindersJob', () => {
  const config: Record<string, string> = {
    'enrollment.requirementReminderCron': '0 8 * * 1',
    'app.timezone': 'Asia/Manila',
  };
  const sendAll = vi.fn();
  let instances: TestingModule[];

  /** An instance of the app. Those given the same store share their locks. */
  const start = async (store = new InMemoryLockStore()) => {
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot(), LocksModule.forRoot()],
      providers: [
        RequirementRemindersJob,
        { provide: RequirementRemindersService, useValue: { sendAll } },
        { provide: ConfigService, useValue: { getOrThrow: (key: string) => config[key] } },
      ],
    }).compile();
    moduleRef.get(LocksStorage).registerSource(store);
    await moduleRef.init();
    instances.push(moduleRef);
    return moduleRef;
  };

  beforeEach(() => {
    instances = [];
    sendAll.mockReset().mockResolvedValue(1);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await Promise.all(instances.map((instance) => instance.close()));
    vi.restoreAllMocks();
  });

  it("runs on the configured schedule, in the school's time zone", async () => {
    const app = await start();
    const job = app.get(SchedulerRegistry).getCronJob(REQUIREMENT_REMINDERS_JOB);

    expect(job.isActive).toBe(true);
    const next = job.nextDate();
    expect([next.weekday, next.hour, next.minute, next.zoneName]).toEqual([1, 8, 0, 'Asia/Manila']);

    await job.fireOnTick();
    await vi.waitFor(() => expect(sendAll).toHaveBeenCalledTimes(1));
  });

  it('stops with the app', async () => {
    const app = await start();
    const job = app.get(SchedulerRegistry).getCronJob(REQUIREMENT_REMINDERS_JOB);
    await app.close();
    instances = [];

    expect(job.isActive).toBe(false);
  });

  it('logs a failed run instead of crashing', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    sendAll.mockRejectedValue(new Error('Database down'));
    const app = await start();

    await app.get(SchedulerRegistry).getCronJob(REQUIREMENT_REMINDERS_JOB).fireOnTick();
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
  });

  it('runs on one instance', async () => {
    const store = new InMemoryLockStore();
    const apps = [await start(store), await start(store)];

    await Promise.all(apps.map((app) => app.get(RequirementRemindersJob).run()));
    expect(sendAll).toHaveBeenCalledTimes(1);
  });
});
