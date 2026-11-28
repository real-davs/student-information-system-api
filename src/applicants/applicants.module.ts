import { Module } from "@nestjs/common";
import { ApplicantsService } from "./applicants.service.js";
import { ApplicantsController } from "./applicants.controller.js";
import { ApplicantsRepository } from "./applicants.repository.js";

@Module({
  controllers: [ApplicantsController],
  providers: [ApplicantsService, ApplicantsRepository],
})
export class ApplicantsModule {}
