import { Test } from "@nestjs/testing";
import { ApplicationsController } from "./applications.controller.js";
import { ApplicationsService } from "./applications.service.js";

describe("ApplicationsController", () => {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  let controller: ApplicationsController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [ApplicationsController],
      providers: [{ provide: ApplicationsService, useValue: service }],
    }).compile();

    controller = moduleRef.get(ApplicationsController);
  });

  it("delegates create to the service", () => {
    const dto = {} as never;
    controller.create(dto);

    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it("delegates findAll to the service", () => {
    controller.findAll({} as never);

    expect(service.findAll).toHaveBeenCalledOnce();
  });

  it("delegates findOne with the id", () => {
    controller.findOne("a1");

    expect(service.findOne).toHaveBeenCalledWith("a1");
  });

  it("delegates update with the id and body", () => {
    const dto = { lastCompletedStep: 2 };
    controller.update("a1", dto);

    expect(service.update).toHaveBeenCalledWith("a1", dto);
  });

  it("delegates remove with the id", () => {
    controller.remove("a1");

    expect(service.remove).toHaveBeenCalledWith("a1");
  });
});
