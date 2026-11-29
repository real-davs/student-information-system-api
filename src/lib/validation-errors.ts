import {
  UnprocessableEntityException,
  type StandardSchemaValidationPipeOptions,
} from "@nestjs/common";

type Issues = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions["exceptionFactory"]>
>[0];

/**
 * The 422 for invalid input, shared by the global validation pipe and the list
 * checks. Each issue keeps its field path ("address.city"). An issue about the
 * whole value has no path, or an empty one.
 */
export const validationException = (
  issues: Issues,
): UnprocessableEntityException =>
  new UnprocessableEntityException({
    message: "Validation failed",
    errors: issues.map((issue) => ({
      path: issue.path
        ?.map((segment) =>
          typeof segment === "object" ? segment.key : segment,
        )
        .join("."),
      message: issue.message,
    })),
  });
