// Login logic, kept out of the controller so it is easy to read and test.
import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { signToken, getTokenExpiry } from '../config/jwt.js';
import { ApiError } from '../utils/ApiError.js';

// ONE message for "no such email" and "wrong password", so an attacker
// can't use the login form to find out which emails have accounts.
const INVALID_CREDENTIALS = 'Invalid email or password';

// A real bcrypt hash of a random string. When the email doesn't exist we still
// run bcrypt.compare against it, so both failure cases take about the same
// time (otherwise "unknown email" would answer noticeably faster).
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', 10);

// The ONLY shape of user data the API sends to the browser. Built field by
// field, so the password hash can never slip through.
export function toPublicUser(user) {
  const org = user.organisation ?? user.organisationId;
  return {
    id: String(user.id ?? user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department ?? null,
    organisation: {
      id: String(org.id ?? org._id),
      name: org.name,
      slug: org.slug,
    },
  };
}

export async function loginWithEmailAndPassword(email, password) {
  // Password is excluded by default (select: false) — ask for it explicitly here only.
  const user = await User.findOne({ email })
    .select('+password')
    .populate('organisationId', 'name slug');

  const passwordOk = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !passwordOk || !user.organisationId) {
    throw new ApiError(401, INVALID_CREDENTIALS);
  }

  const token = signToken({ _id: user._id, organisationId: user.organisationId._id, role: user.role });
  return {
    token,
    tokenType: 'Bearer',
    expiresAt: getTokenExpiry(token).toISOString(),
    user: toPublicUser(user),
  };
}
