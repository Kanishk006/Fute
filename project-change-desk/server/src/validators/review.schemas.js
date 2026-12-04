import { z } from 'zod';

export const MAX_COMMENT_LENGTH = 1000;

// Printable text only: control characters (except tab/newline) are refused.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const REQUIRED = 'A comment is required when rejecting a change';
const comment = z
  .string({ error: (issue) => (issue.input === undefined || issue.input === null ? REQUIRED : 'Comment must be text') })
  .trim()
  .max(MAX_COMMENT_LENGTH, { error: `Comment must be at most ${MAX_COMMENT_LENGTH} characters` })
  .refine((s) => !CONTROL_CHARS.test(s), { error: 'Comment contains invalid characters' });

// .strict(): reviewerId, organisationId, status... in the body are rejected, never used.

// POST /api/changes/:changeId/approve  -> comment optional ("" or missing = no comment)
export const approveSchema = z
  .object({ comment: comment.optional().nullable() })
  .strict()
  .transform(({ comment: c }) => ({ comment: c ? c : null }));

// POST /api/changes/:changeId/reject   -> comment REQUIRED (not just spaces)
export const rejectSchema = z
  .object({
    comment: comment.pipe(z.string().min(1, { error: REQUIRED })),
  })
  .strict();

// GET feeds: optional ?limit=1..100 (other query parameters are ignored, never trusted)
export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
