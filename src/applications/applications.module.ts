import { ApplicationPolicy } from "./application.policy.js";
import { Module } from "@nestjs/common";
import { ApplicationsService } from "./applications.service.js";
import { ApplicationsController } from "./applications.controller.js";
import { ApplicationsRepository } from "./applications.repository.js";

@Module({
  controllers: [ApplicationsController],
  providers: [ApplicationPolicy, ApplicationsService, ApplicationsRepository],
})
export class ApplicationsModule {}
