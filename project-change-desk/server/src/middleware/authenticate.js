// authenticate: "WHO is making this request?"
//
// 1. Read the token from the header   Authorization: Bearer <token>
// 2. Check its signature and expiry.
// 3. Load the user from MongoDB. The DATABASE is the source of truth: if the
//    user was deleted or their role/organisation changed, we use the current
//    values, not the ones written in the token when it was issued.
// 4. Put the trusted user on req.user for the next middleware/controller.
//
// Anything the client sends (body, query string, custom headers) is never
// used to decide the user's organisation or role.
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { verifyToken } from '../config/jwt.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const unauthorized = (message) => {
  const err = new ApiError(401, message);
  err.headers = { 'WWW-Authenticate': 'Bearer' }; // standard hint for 401 responses
  return err;
};

function readBearerToken(req) {
  const header = req.get('authorization') || '';
  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (!scheme) return null;
  if (scheme.toLowerCase() !== 'bearer' || !token || rest.length) {
    throw unauthorized('Authorization header must be: Bearer <token>');
  }
  return token;
}

export async function authenticate(req, res, next) {
  const token = readBearerToken(req);
  if (!token) throw unauthorized('Authentication required');

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw unauthorized('Session expired. Please log in again');
    }
    throw unauthorized('Invalid authentication token'); // bad signature, malformed, wrong algorithm...
  }

  if (!mongoose.isValidObjectId(payload.sub)) {
    throw unauthorized('Invalid authentication token');
  }

  // populate() swaps organisationId for the actual organisation document.
  const user = await User.findById(payload.sub)
    .populate('organisationId', 'name slug branding')
    .lean();

  // The User model has no "active" flag yet, so "still exists, and so does
  // their organisation" is the check. Add an isActive test here if one is added.
  if (!user || !user.organisationId) {
    throw unauthorized('Invalid authentication token');
  }

  const org = user.organisationId;
  req.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department ?? null, // missing on not-yet-migrated users = unassigned
    organisationId: org._id, // ObjectId, ready to use in queries
    organisation: { id: String(org._id), name: org.name, slug: org.slug, branding: org.branding },
  };
  next();
}
