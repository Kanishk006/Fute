import { listOrganisationUsers, setUserDepartment, toPublicMember } from '../services/user.service.js';
import { DEPARTMENTS } from '../config/departments.js';

// GET /api/users   (admin) -> users of the admin's own organisation
export async function listUsers(req, res) {
  const users = await listOrganisationUsers(req.user.organisationId);
  res.status(200).json({ success: true, departments: DEPARTMENTS, users: users.map(toPublicMember) });
}

// PATCH /api/users/:userId/department   (admin)  { department: "Finance" | null }
export async function updateDepartment(req, res) {
  const user = await setUserDepartment({
    organisationId: req.user.organisationId, // from the database, never the request
    userId: req.params.userId,
    department: req.body.department,
  });
  res.status(200).json({ success: true, user: toPublicMember(user) });
}
