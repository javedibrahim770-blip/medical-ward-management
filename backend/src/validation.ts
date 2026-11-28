import type { Context, Env } from "hono";

type ValidationIssue = {
  path: readonly PropertyKey[];
  message: string;
};

/** "Validation failed" with one readable message per invalid field. */
export function validationError<E extends Env>(
  c: Context<E>,
  error: { issues: readonly ValidationIssue[] },
) {
  return c.json(
    {
      error: "Validation failed",
      details: error.issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "request",
        message: issue.message || "Invalid value",
      })),
    },
    400,
  );
}
