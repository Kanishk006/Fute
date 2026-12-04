import api from './api.js';

// GET /api/changes/pending -> changes waiting for a decision (your organisation)
export async function getPendingChanges() {
  const { data } = await api.get('/changes/pending');
  return data.changes;
}

// GET /api/changes/approved -> approved changes only (your organisation)
export async function getApprovedChanges(limit = 50) {
  const { data } = await api.get('/changes/approved', { params: { limit } });
  return data.changes;
}

// POST /api/changes/:id/approve  { comment? }   (reviewers only, enforced by the server)
export async function approveChange(changeId, comment) {
  const { data } = await api.post(`/changes/${encodeURIComponent(changeId)}/approve`, comment ? { comment } : {});
  return data;
}

// POST /api/changes/:id/reject   { comment }    (reviewers only, comment required)
export async function rejectChange(changeId, comment) {
  const { data } = await api.post(`/changes/${encodeURIComponent(changeId)}/reject`, { comment });
  return data;
}

// GET /api/changes/:id/history -> audit trail of one change
export async function getChangeHistory(changeId) {
  const { data } = await api.get(`/changes/${encodeURIComponent(changeId)}/history`);
  return data;
}
