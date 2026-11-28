import { Test } from "@nestjs/testing";
import { ApplicantsController } from "./applicants.controller.js";
import { ApplicantsService } from "./applicants.service.js";

describe("ApplicantsController", () => {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  let controller: ApplicantsController;

  beforeEach(async () => {
    vi.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [ApplicantsController],
      providers: [{ provide: ApplicantsService, useValue: service }],
    }).compile();

    controller = moduleRef.get(ApplicantsController);
  });

  it("delegates create to the service", async () => {
    const dto = {} as never;
    service.create.mockResolvedValue("created");

    await expect(controller.create(dto)).resolves.toBe("created");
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
    const dto = { firstName: "Ana" };
    controller.update("a1", dto);

    expect(service.update).toHaveBeenCalledWith("a1", dto);
  });

  it("delegates remove with the id", () => {
    controller.remove("a1");

    expect(service.remove).toHaveBeenCalledWith("a1");
  });
});
