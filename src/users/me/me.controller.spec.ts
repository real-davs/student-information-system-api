import { Test } from '@nestjs/testing';
import type { User } from '../entities/user.entity.js';
import { MeController } from './me.controller.js';

describe('MeController', () => {
  let controller: MeController;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MeController],
    }).compile();

    controller = moduleRef.get(MeController);
  });

  it('returns the signed-in user with their permissions', () => {
    const user: User = {
      id: 'u1',
      name: 'Ada',
      email: 'ada@example.com',
      emailVerifiedAt: null,
      deactivatedAt: null,
      roles: ['student'],
    };

    expect(controller.me(user)).toEqual({
      ...user,
      permissions: [
        'attendance.viewOwn',
        'classAnnouncements.view',
        'curricula.viewOwn',
        'enrollmentStatus.viewOwn',
        'enrollments.viewOwn',
        'grades.viewOwn',
        'studentRequirements.viewOwn',
        'students.updateOwn',
        'students.viewOwn',
      ],
    });
  });
});
