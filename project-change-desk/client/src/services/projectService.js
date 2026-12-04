import api from './api.js';

// GET /api/projects -> projects of the logged-in user's organisation only.
// The server decides the organisation from the token; we never send one.
export async function getProjects() {
  const { data } = await api.get('/projects');
  return data.projects;
}
