import { Module } from '@nestjs/common';
import { StudentsModule } from '../../students/students.module.js';
import { ApplicationsModule } from '../applications.module.js';
import { DecisionPolicy } from './decision.policy.js';
import { DecisionsController } from './decisions.controller.js';
import { DecisionsRepository } from './decisions.repository.js';
import { DecisionsService } from './decisions.service.js';

@Module({
  imports: [ApplicationsModule, StudentsModule],
  controllers: [DecisionsController],
  providers: [DecisionPolicy, DecisionsService, DecisionsRepository],
})
export class DecisionsModule {}
