// User department helpers used by server-side scripts only (there is no API
// endpoint for changing departments, roles or organisations).
import { DEFAULT_DEPARTMENT_BY_ROLE, DEPARTMENTS } from '../config/departments.js';
import { User } from '../models/index.js';

/**
 * Sets one user's department (null = unassigned). Used by `npm run set-department`.
 * Only the department changes; role, organisation and password are never touched.
 */
export async function setDepartmentByEmail(email, department) {
  if (department !== null && !DEPARTMENTS.includes(department)) {
    throw new Error(`Department must be one of: ${DEPARTMENTS.join(', ')} (or "none")`);
  }
  const user = await User.findOneAndUpdate(
    { email: String(email).trim().toLowerCase() },
    { $set: { department } },
    { returnDocument: 'after', runValidators: true },
  )
    .select('email role department')
    .lean();
  if (!user) throw new Error(`No user with email ${email}`);
  return user;
}

/**
 * MIGRATION: give a default department to users that have NO department field
 * yet (accounts created before departments existed).
 *   designer -> Design, marketing -> Marketing, everyone else -> null (unassigned)
 * Non-destructive: users that already have the field (including an explicit
 * null) are never touched. Safe to run any number of times.
 *
 * @param {{ apply: boolean }} options  apply=false only reports what would change
 * @returns {Promise<Array<{ email, role, department }>>}
 */
export async function applyDefaultDepartments({ apply }) {
  const missing = await User.find({ department: { $exists: false } }).select('email role').lean();
  const plan = missing.map((u) => ({
    _id: u._id,
    email: u.email,
    role: u.role,
    department: DEFAULT_DEPARTMENT_BY_ROLE[u.role] ?? null,
  }));
  if (apply && plan.length) {
    await User.bulkWrite(
      plan.map((p) => ({
        updateOne: {
          // Re-check $exists so a value set in the meantime is never overwritten.
          filter: { _id: p._id, department: { $exists: false } },
          update: { $set: { department: p.department } },
        },
      })),
    );
  }
  return plan.map(({ email, role, department }) => ({ email, role, department }));
}
