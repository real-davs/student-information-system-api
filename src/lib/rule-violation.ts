import { ConflictException } from '@nestjs/common';
import type { RuleCodeEnum } from './enums/rule-code.js';

/**
 * A 409 for a broken business rule. Nest's usual error body gains a stable
 * `rule` code, plus any `context` the app may show (a capacity, a limit):
 *
 * `{ statusCode: 409, error: "Conflict", message, rule, ...context }`
 *
 * Duplicates and deletes of records still in use stay plain 409s.
 */
export class RuleViolation extends ConflictException {
  constructor(
    readonly rule: RuleCodeEnum,
    message: string,
    context: Record<string, unknown> = {},
  ) {
    super({
      ...context,
      statusCode: 409,
      error: 'Conflict',
      message,
      rule,
    });
  }
}
