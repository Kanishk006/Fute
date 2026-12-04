// Approval workflow endpoints. `authenticate` has set req.user (from the
// database); for decisions, requireRole('reviewer') and validate(...) ran too.
import {
  decideChange,
  listPendingChanges,
  listApprovedChanges,
  getChangeHistory,
  toPublicReview,
  toPublicPendingItem,
} from '../services/review.service.js';
import { listQuerySchema } from '../validators/review.schemas.js';
import { ApiError } from '../utils/ApiError.js';

function parseListQuery(query) {
  const result = listQuerySchema.safeParse(query ?? {});
  if (!result.success) throw new ApiError(400, 'limit must be a whole number between 1 and 100');
  return result.data;
}

async function decide(req, res, decision) {
  const { review, notificationsCreated } = await decideChange({
    user: req.user, // reviewer id and organisation come from the database, not the request
    changeId: req.params.changeId,
    decision,
    comment: req.body.comment,
  });
  const populated = await review.populate([
    { path: 'projectId', select: 'name' },
    { path: 'reviewerId', select: 'name' },
  ]);
  res.status(200).json({ success: true, review: toPublicReview(populated.toObject()), notificationsCreated });
}

// POST /api/changes/:changeId/approve   { comment?: string }
export const approveChange = (req, res) => decide(req, res, 'approved');

// POST /api/changes/:changeId/reject    { comment: string }
export const rejectChange = (req, res) => decide(req, res, 'rejected');

// GET /api/changes/pending   (review queue, any role may view)
export async function getPendingChanges(req, res) {
  const items = await listPendingChanges(req.user.organisationId);
  res.status(200).json({ success: true, count: items.length, changes: items.map(toPublicPendingItem) });
}

// GET /api/changes/approved?limit=50   (approved feed, any role may view)
export async function getApprovedChanges(req, res) {
  const { limit } = parseListQuery(req.query);
  const reviews = await listApprovedChanges(req.user.organisationId, { limit });
  res.status(200).json({ success: true, count: reviews.length, changes: reviews.map(toPublicReview) });
}

// GET /api/changes/:changeId/history   (audit trail of one change)
export async function getHistory(req, res) {
  const { comparison, change, reviews } = await getChangeHistory(req.user.organisationId, req.params.changeId);
  res.status(200).json({
    success: true,
    change: {
      id: String(change._id),
      field: change.field,
      reviewStatus: change.reviewStatus,
      comparisonId: String(comparison._id),
      project: comparison.projectId?.name ? { id: String(comparison.projectId._id), name: comparison.projectId.name } : null,
    },
    history: reviews.map(toPublicReview),
  });
}
