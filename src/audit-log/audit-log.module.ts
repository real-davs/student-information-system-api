import { Global, Module } from "@nestjs/common";
import { AuditLogController } from "./audit-log.controller.js";
import { AuditLogPolicy } from "./audit-log.policy.js";
import { AuditLogRepository } from "./audit-log.repository.js";
import { AuditService } from "./audit.service.js";

/** Global: almost every repository records its writes through AuditService. */
@Global()
@Module({
  controllers: [AuditLogController],
  providers: [AuditService, AuditLogRepository, AuditLogPolicy],
  exports: [AuditService],
})
export class AuditLogModule {}
