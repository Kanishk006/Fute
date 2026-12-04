// requireRole: "is this user ALLOWED to do this?"  Use AFTER authenticate:
//   router.post('/:id/approve', authenticate, requireRole('reviewer'), approveChange);
//   router.get('/x', authenticate, requireRole('designer', 'reviewer'), handler);
//
// 401 = we don't know who you are (not logged in).
// 403 = we know who you are, but your role may not do this.
import { ROLE_VALUES } from '../config/roles.js';
import { ApiError } from '../utils/ApiError.js';

export function requireRole(...allowedRoles) {
  // Catch typos like requireRole('reviwer') when the app starts, not in production.
  const unknown = allowedRoles.filter((role) => !ROLE_VALUES.includes(role));
  if (allowedRoles.length === 0 || unknown.length) {
    throw new Error(`requireRole() needs valid roles. Unknown: ${unknown.join(', ') || '(none given)'}`);
  }

  return (req, res, next) => {
    if (!req.user) throw new ApiError(401, 'Authentication required');
    if (!allowedRoles.includes(req.user.role)) {
      throw new ApiError(403, 'You do not have permission to perform this action');
    }
    next();
  };
}
