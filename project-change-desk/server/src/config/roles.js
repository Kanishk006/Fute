// The roles a user can have inside their organisation. Defined once so the
// User model, Organisation approval settings and auth middleware all agree.
//
// A ROLE decides what a user may DO (permissions).
// A DEPARTMENT (see departments.js) decides which approved changes concern them.
export const ROLES = Object.freeze({
  DESIGNER: 'designer', // uploads new document versions and runs comparisons
  REVIEWER: 'reviewer', // approves or rejects changes
  MARKETING: 'marketing', // read-only member (sees projects, reviews, feed)
  ADMIN: 'admin', // manages the departments of users in its own organisation ONLY
});

export const ROLE_VALUES = Object.values(ROLES);
