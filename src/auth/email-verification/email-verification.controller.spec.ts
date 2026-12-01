import { EmailVerificationService } from '@nestjs/authentication';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '../../users/entities/user.entity.js';
import { EmailVerificationController } from './email-verification.controller.js';

describe('EmailVerificationController', () => {
  const service = { verify: vi.fn(), send: vi.fn() };
  let controller: EmailVerificationController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [EmailVerificationController],
      providers: [{ provide: EmailVerificationService, useValue: service }],
    }).compile();

    controller = moduleRef.get(EmailVerificationController);
  });

  it('confirms a valid token', async () => {
    service.verify.mockResolvedValue({ email: 'ada@example.com' });

    await expect(controller.verify({ token: 'good' })).resolves.toEqual({
      email: 'ada@example.com',
      emailVerified: true,
    });
    expect(service.verify).toHaveBeenCalledWith('good');
  });

  it('rejects an invalid or expired token', async () => {
    service.verify.mockResolvedValue(null);

    await expect(controller.verify({ token: 'bad' })).rejects.toThrow(BadRequestException);
  });

  it('sends the link again to an unverified user', async () => {
    const user: User = {
      id: 'u1',
      name: 'Ada',
      email: 'ada@example.com',
      emailVerifiedAt: null,
      deactivatedAt: null,
      roles: ['applicant'],
    };

    await controller.resend(user);

    expect(service.send).toHaveBeenCalledWith(user);
  });

  it('does not resend to an address that is already verified', async () => {
    const user: User = {
      id: 'u1',
      name: 'Ada',
      email: 'ada@example.com',
      emailVerifiedAt: '2026-11-27T08:00:00.000Z',
      deactivatedAt: null,
      roles: ['applicant'],
    };

    await expect(controller.resend(user)).rejects.toThrow(ConflictException);
    expect(service.send).not.toHaveBeenCalled();
  });
});
