import type { ValidationIssue, z } from '@ctbs/shared';
import { AppError } from './errors.js';

/**
 * Parse and validate an unknown input with a shared Zod 4 schema,
 * throwing a structured 400 AppError (VALIDATION_ERROR) on failure.
 */
export function parseWithSchema<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
  message = 'Request validation failed',
): z.infer<TSchema> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  const details: ValidationIssue[] = result.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || 'root',
    message: issue.message,
  }));

  throw new AppError(400, 'VALIDATION_ERROR', message, details);
}
