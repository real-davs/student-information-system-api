import { Module } from '@nestjs/common';
import { SectionPolicy } from './section.policy.js';
import { SectionsController } from './sections.controller.js';
import { SectionsRepository } from './sections.repository.js';
import { SectionsService } from './sections.service.js';

@Module({
  controllers: [SectionsController],
  providers: [SectionPolicy, SectionsService, SectionsRepository],
})
export class SectionsModule {}
