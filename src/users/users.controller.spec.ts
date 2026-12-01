import { Test } from '@nestjs/testing';
import { UserRolesService } from './roles/user-roles.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

describe('UsersController', () => {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    deactivate: vi.fn(),
    activate: vi.fn(),
  };

  const roles = { grant: vi.fn(), revoke: vi.fn() };

  let controller: UsersController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: service },
        { provide: UserRolesService, useValue: roles },
      ],
    }).compile();

    controller = moduleRef.get(UsersController);
  });

  it('delegates create to the service', async () => {
    const dto = {} as never;
    await controller.create(dto);

    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it('delegates findAll and findOne to the service', async () => {
    await controller.findAll({} as never, {} as never);
    await controller.findOne('u2');

    expect(service.findAll).toHaveBeenCalledOnce();
    expect(service.findOne).toHaveBeenCalledWith('u2');
  });

  it('delegates update, deactivate and activate to the service', async () => {
    const dto = { firstName: 'Ada', lastName: 'Lovelace' };
    const caller = { id: 'admin' } as never;
    await controller.update('u1', dto);
    await controller.deactivate('u1', caller);
    await controller.activate('u1');

    expect(service.update).toHaveBeenCalledWith('u1', dto);
    expect(service.deactivate).toHaveBeenCalledWith('u1', caller);
    expect(service.activate).toHaveBeenCalledWith('u1');
  });

  it('delegates role changes to the role service', async () => {
    await controller.grantRole('u2', 'registrar');
    await controller.revokeRole('u2', 'student');

    expect(roles.grant).toHaveBeenCalledWith('u2', 'registrar');
    expect(roles.revoke).toHaveBeenCalledWith('u2', 'student');
  });
});
