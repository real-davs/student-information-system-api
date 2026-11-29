import {
  BadRequestException,
  type StandardSchemaValidationPipeOptions,
} from "@nestjs/common";

type Issues = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions["exceptionFactory"]>
>[0];
type Issue = Issues[number];

/** Past this many issues the rest are left out, so a body stays small. */
const MAX_ISSUES = 100;

const pathOf = (issue: Issue): string =>
  (issue.path ?? [])
    .map((segment) =>
      String(typeof segment === "object" ? segment.key : segment),
    )
    .join(".");

/**
 * The 400 for invalid input. `message` is the flat list Nest gives by default
 * ("password: Too short"); `errors` groups the same messages by field path for
 * forms. An issue about the whole value is under the key `""`.
 */
export const validationException = (issues: Issues): BadRequestException => {
  const message: string[] = [];
  const errors: Record<string, string[]> = {};

  for (const issue of issues.slice(0, MAX_ISSUES)) {
    const path = pathOf(issue);
    message.push(path ? `${path}: ${issue.message}` : issue.message);
    (errors[path] ??= []).push(issue.message);
  }
  if (issues.length > MAX_ISSUES) {
    message.push(`${issues.length - MAX_ISSUES} more errors left out.`);
  }

  return new BadRequestException({
    statusCode: 400,
    error: "Bad Request",
    message,
    errors,
  });
};
