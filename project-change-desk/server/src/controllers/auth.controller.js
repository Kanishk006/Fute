// Auth endpoints. By the time these run, `validate` has cleaned req.body
// (login) or `authenticate` has set req.user (me).
import { loginWithEmailAndPassword, toPublicUser } from '../services/auth.service.js';

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = req.body;
  const result = await loginWithEmailAndPassword(email, password);
  res.status(200).json({ success: true, ...result });
}

// GET /api/auth/me
export function getMe(req, res) {
  res.status(200).json({ success: true, user: toPublicUser(req.user) });
}
