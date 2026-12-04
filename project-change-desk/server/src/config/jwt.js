// Creates and checks login tokens (JSON Web Tokens).
//
// A JWT is a small signed string: anyone can READ what is inside, but only
// someone with JWT_SECRET can CREATE a valid one. If a single character is
// changed, the signature check fails. So we can trust a token's contents as
// long as verifyToken() accepts it.
import jwt from 'jsonwebtoken';
import { env } from './env.js';

const ALGORITHM = 'HS256'; // pin the algorithm so a token can't pick a weaker one
const MIN_SECRET_LENGTH = 32;
const EXAMPLE_SECRET = 'replace-with-a-long-random-string'; // value from .env.example

// Called once at startup (server.js). Refuses to run with a missing, short
// or example secret, or an invalid expiry, instead of failing on first login.
export function assertJwtConfig() {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is not set. Add a long random string to server/.env');
  }
  if (env.jwtSecret === EXAMPLE_SECRET || env.jwtSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be your own random string of at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  try {
    jwt.sign({}, env.jwtSecret, { expiresIn: env.jwtExpiresIn, algorithm: ALGORITHM });
  } catch {
    throw new Error(`JWT_EXPIRES_IN "${env.jwtExpiresIn}" is invalid. Use a value like 1h, 30m or 1d`);
  }
}

// Only IDs and the role go in the token. No password, no email.
export function signToken(user) {
  assertJwtConfig(); // also protects scripts/tests that skip server.js
  return jwt.sign(
    { organisationId: String(user.organisationId), role: user.role },
    env.jwtSecret,
    {
      subject: String(user._id), // standard "sub" claim = user id
      expiresIn: env.jwtExpiresIn,
      algorithm: ALGORITHM,
    },
  );
}

// Returns the payload if the signature and expiry are valid, otherwise throws
// (TokenExpiredError / JsonWebTokenError from the jsonwebtoken library).
export function verifyToken(token) {
  assertJwtConfig();
  return jwt.verify(token, env.jwtSecret, { algorithms: [ALGORITHM] });
}

// Expiry time as a Date, so the frontend can show/plan for it.
export function getTokenExpiry(token) {
  const { exp } = jwt.decode(token);
  return new Date(exp * 1000);
}
