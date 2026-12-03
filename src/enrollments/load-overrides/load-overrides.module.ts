import { Module } from '@nestjs/common';
import { LoadOverridePolicy } from './load-override.policy.js';
import { LoadOverridesController } from './load-overrides.controller.js';
import { LoadOverridesRepository } from './load-overrides.repository.js';
import { LoadOverridesService } from './load-overrides.service.js';

@Module({
  controllers: [LoadOverridesController],
  providers: [LoadOverridePolicy, LoadOverridesService, LoadOverridesRepository],
})
export class LoadOverridesModule {}
