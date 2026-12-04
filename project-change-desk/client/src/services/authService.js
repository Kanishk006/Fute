import api from './api.js';

// POST /api/auth/login -> { token, tokenType, expiresAt, user }
export async function login(email, password) {
  const { data } = await api.post('/auth/login', { email, password });
  return data;
}

// GET /api/auth/me -> the logged-in user (uses the stored token)
export async function getCurrentUser() {
  const { data } = await api.get('/auth/me');
  return data.user;
}
