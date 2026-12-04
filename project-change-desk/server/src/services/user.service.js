// User administration: listing an organisation's users and assigning
// departments. Used by admins only (see routes/user.routes.js).
// Only the DEPARTMENT can be changed here, never role, organisation or password.
import mongoose from 'mongoose';
import { DEFAULT_DEPARTMENT_BY_ROLE } from '../config/departments.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

export function listOrganisationUsers(organisationId) {
  return User.find({ organisationId }).select('name email role department createdAt').sort({ name: 1 }).lean();
}

export async function setUserDepartment({ organisationId, userId, department }) {
  const notFound = new ApiError(404, 'User not found');
  if (!mongoose.isValidObjectId(userId)) throw notFound;

  // The filter includes the admin's organisation: a user of another
  // organisation gives the same 404 as a user that doesn't exist.
  const user = await User.findOneAndUpdate(
    { _id: userId, organisationId },
    { $set: { department } },
    { returnDocument: 'after', runValidators: true },
  )
    .select('name email role department createdAt')
    .lean();
  if (!user) throw notFound;
  return user;
}

export function toPublicMember(u) {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    department: u.department ?? null,
  };
}

/**
 * MIGRATION: give a default department to users that have NO department field
 * yet (accounts created before departments existed).
 *   designer -> Design, marketing -> Marketing, everyone else -> null (unassigned)
 * Non-destructive: users that already have the field (including an explicit
 * null set by an admin) are never touched. Safe to run any number of times.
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
