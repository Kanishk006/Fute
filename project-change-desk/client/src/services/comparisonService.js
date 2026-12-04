import api from './api.js';

const base = (projectId) => `/projects/${encodeURIComponent(projectId)}`;

// POST /api/projects/:projectId/compare -> { comparison, reused }
// Only version NUMBERS are sent. The server loads the text from the database.
export async function compareVersions(projectId, oldVersion, newVersion) {
  const { data } = await api.post(
    `${base(projectId)}/compare`,
    { oldVersion, newVersion },
    { timeout: 180_000 }, // the AI call can take a while (server timeout + one retry)
  );
  return { comparison: data.comparison, reused: data.reused };
}

// GET /api/projects/:projectId/comparisons -> past comparisons (without change details)
export async function listComparisons(projectId) {
  const { data } = await api.get(`${base(projectId)}/comparisons`);
  return data.comparisons;
}

// GET /api/projects/:projectId/comparisons/:id -> one comparison with all changes
export async function getComparison(projectId, comparisonId) {
  const { data } = await api.get(`${base(projectId)}/comparisons/${encodeURIComponent(comparisonId)}`);
  return data.comparison;
}
