import { Controller, Get, Query } from "@nestjs/common";
import { Authenticate, AuthenticationContext } from "@nestjs/authentication";
import { Can } from "@nestjs/authorization";
import { ApiBearerAuth, ApiOkResponse } from "@nestjs/swagger";
import type { ListQuery } from "../lib/list-query.js";
import { ApiValidationError, paginated } from "../openapi/responses.js";
import type { User } from "../users/users.schema.js";
import { auditLogList } from "./audit-log.list.js";
import { AuditLogPolicy } from "./audit-log.policy.js";
import { AuditLogRepository } from "./audit-log.repository.js";
import { auditLogEntry } from "./entities/audit-log-entry.entity.js";

/** Read-only: no route writes entries. */
@ApiBearerAuth()
@Authenticate({ verifiedEmail: true })
@Controller("audit-log")
export class AuditLogController {
  constructor(
    private readonly auditLogRepository: AuditLogRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  @ApiOkResponse({ standardSchema: paginated(auditLogEntry) })
  @ApiValidationError()
  @Get()
  @Can(AuditLogPolicy, "read")
  findAll(@Query({ schema: auditLogList.schema }) query: ListQuery) {
    return this.auditLogRepository.findAll(
      auditLogList.window(query, this.context.requireUser()),
    );
  }
}
