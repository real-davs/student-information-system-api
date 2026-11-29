import { Test } from '@nestjs/testing';
import type { User } from '../users.schema.js';
import { MeController } from './me.controller.js';

describe('MeController', () => {
  let controller: MeController;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MeController],
    }).compile();

    controller = moduleRef.get(MeController);
  });

  it('returns the signed-in user', () => {
    const user: User = {
      id: 'u1',
      name: 'Ada',
      email: 'ada@example.com',
      emailVerifiedAt: null,
      deactivatedAt: null,
      roles: ['applicant'],
    };

    expect(controller.me(user)).toBe(user);
  });
});
