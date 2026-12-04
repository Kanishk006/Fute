// Zod schemas describe what a valid request body looks like. The `validate`
// middleware checks incoming data against them before the controller runs.
import { z } from 'zod';

export const loginSchema = z.object({
  // trim + lowercase BEFORE checking, so " Designer@Alpha.demo " matches the
  // email stored in the database (User.email is saved lowercase).
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Please provide a valid email address' })),
  // Not trimmed: spaces can be part of a password. The max length stops
  // someone sending megabytes to the (deliberately slow) bcrypt check.
  password: z
    .string({ error: 'Password is required' })
    .min(1, { error: 'Password is required' })
    .max(128, { error: 'Password is too long' }),
});
