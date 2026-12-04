import api from './api.js';

// GET /api/users (admin only) -> { users, departments }
export async function listUsers() {
  const { data } = await api.get('/users');
  return { users: data.users, departments: data.departments };
}

// PATCH /api/users/:id/department (admin only)  department: string | null
export async function setUserDepartment(userId, department) {
  const { data } = await api.patch(`/users/${encodeURIComponent(userId)}/department`, { department });
  return data.user;
}
