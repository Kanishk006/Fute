import { z } from 'zod';
import { DEPARTMENTS } from '../config/departments.js';

// PATCH /api/users/:userId/department   { "department": "Finance" } or { "department": null }
// .strict(): role, organisationId, email... are rejected. Only the department can change.
export const setDepartmentSchema = z
  .object({
    department: z.enum(DEPARTMENTS, { error: `department must be one of: ${DEPARTMENTS.join(', ')} (or null)` }).nullable(),
  })
  .strict();
