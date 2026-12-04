// The only departments that exist. Used for:
//  - the AI's affectedDepartments (JSON Schema enum + Zod validation)
//  - User.department (which approved changes a user is notified about)
export const DEPARTMENTS = Object.freeze([
  'Design',
  'Marketing',
  'Sales',
  'Construction',
  'Finance',
  'Operations',
]);

// Default department for users who don't have one yet (migration + seed).
// Only roles that clearly imply a department get one. Reviewers and anyone
// else stay UNASSIGNED (null) until a department is set with
// `npm run set-department` (server-side only).
// We never guess (e.g. we don't assume reviewers belong to Design).
export const DEFAULT_DEPARTMENT_BY_ROLE = Object.freeze({
  designer: 'Design',
  marketing: 'Marketing',
});
