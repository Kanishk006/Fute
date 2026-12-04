// Reusable middleware: validate(schema) checks req.body against a Zod schema.
//   router.post('/login', validate(loginSchema), login);
// Valid -> req.body is replaced with the CLEANED data (trimmed, lowercased,
//          unknown fields removed) and the controller runs.
// Invalid -> 400 with a list of what is wrong, and the controller never runs.
import { ApiError } from '../utils/ApiError.js';

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ApiError(400, 'Validation failed', details);
    }
    req.body = result.data;
    next();
  };
}
