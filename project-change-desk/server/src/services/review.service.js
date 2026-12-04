// The approval workflow: approve/reject single changes, the review queue,
// the approved-changes feed and the audit history.
//
// ONE DECISION = three writes that must agree:
//   1. ChangeReview  (audit record, insert-only, unique per change)
//   2. Comparison.changes[n].reviewStatus  pending -> approved/rejected
//   3. Notifications (approvals only)
//
// CONSISTENCY:
// - If MongoDB supports transactions (Atlas: yes), all three run in ONE
//   transaction: either everything is saved or nothing is.
// - Without transactions (a single local mongod) they run in the same order
//   without that guarantee. The audit record is written FIRST and is the
//   source of truth. If a later step fails, repeating the request finds the
//   existing audit record (unique index), repairs the missing steps
//   (idempotent), and answers 409 "already decided".
// - In BOTH modes a change can only ever be decided once: the unique index on
//   ChangeReview.changeId plus a conditional "only if still pending" update.
import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';
import { ChangeReview, Comparison } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { notifyApproval } from './notification.service.js';

const notFound = () => new ApiError(404, 'Change not found');
const alreadyDecided = (status) =>
  new ApiError(409, `This change has already been ${status}. Decisions are final`, {
    code: 'ALREADY_DECIDED',
    reviewStatus: status,
  });
const isDuplicateKey = (err) => err?.code === 11000;

// ---------- Decide ----------

async function applyDecision({ user, changeId, decision, comment, session }) {
  // 1. Find the change INSIDE the reviewer's organisation. Another organisation's
  //    change id gives exactly the same 404 as an id that doesn't exist.
  const comparison = await Comparison.findOne({
    organisationId: user.organisationId,
    status: 'completed',
    'changes._id': changeId,
  }).session(session);
  if (!comparison) throw notFound();

  const change = comparison.changes.id(changeId);
  if (change.reviewStatus !== 'pending') throw alreadyDecided(change.reviewStatus);

  const decidedAt = new Date();

  // 2. Audit record. The unique index on changeId rejects a second decision.
  const [review] = await ChangeReview.create(
    [
      {
        organisationId: user.organisationId,
        projectId: comparison.projectId,
        comparisonId: comparison._id,
        changeId: change._id,
        reviewerId: user.id,
        decision,
        comment,
        previousStatus: 'pending',
        newStatus: decision,
        decidedAt,
        snapshot: {
          field: change.field,
          changeType: change.changeType,
          oldValue: change.oldValue,
          newValue: change.newValue,
          oldVersion: comparison.oldVersion,
          newVersion: comparison.newVersion,
          affectedDepartments: change.affectedDepartments,
          suggestedAction: change.suggestedAction,
          impactBasis: change.impactBasis,
          verificationStatus: change.verification?.status,
          source: change.source,
        },
      },
    ],
    { session },
  );

  // 3. Status on the change, ONLY if it is still pending (guards against races).
  const update = await Comparison.updateOne(
    {
      _id: comparison._id,
      organisationId: user.organisationId,
      changes: { $elemMatch: { _id: change._id, reviewStatus: 'pending' } },
    },
    {
      $set: {
        'changes.$.reviewStatus': decision,
        'changes.$.reviewedBy': user.id,
        'changes.$.reviewedAt': decidedAt,
        'changes.$.reviewComment': comment,
      },
    },
    { session },
  );
  if (update.modifiedCount !== 1) throw alreadyDecided('decided');

  // 4. Notifications: approvals only. Rejections notify nobody.
  const notificationsCreated =
    decision === 'approved' ? await notifyApproval({ comparison, change, review, session }) : 0;

  return { review, comparisonId: comparison._id, notificationsCreated };
}

// After a failure without transactions: make the comparison and notifications
// match the audit record. Safe to run any number of times.
async function repairFromAudit(organisationId, changeId) {
  const review = await ChangeReview.findOne({ organisationId, changeId }).lean();
  if (!review) return null;
  try {
    await Comparison.updateOne(
      { _id: review.comparisonId, organisationId, changes: { $elemMatch: { _id: changeId, reviewStatus: 'pending' } } },
      {
        $set: {
          'changes.$.reviewStatus': review.decision,
          'changes.$.reviewedBy': review.reviewerId,
          'changes.$.reviewedAt': review.decidedAt,
          'changes.$.reviewComment': review.comment,
        },
      },
    );
    if (review.decision === 'approved') {
      const comparison = await Comparison.findOne({ _id: review.comparisonId, organisationId }).lean();
      const change = comparison?.changes.find((c) => String(c._id) === String(changeId));
      if (change) await notifyApproval({ comparison, change, review });
    }
  } catch (err) {
    console.error('Review repair failed (will be retried on the next request):', err.message);
  }
  return review;
}

/**
 * Approve or reject one change.
 * @param {{ user: object, changeId: string, decision: 'approved'|'rejected', comment: string|null }} args
 */
export async function decideChange({ user, changeId, decision, comment }) {
  if (!mongoose.isValidObjectId(changeId)) throw notFound();

  const useTransaction = await supportsTransactions();
  try {
    if (!useTransaction) {
      return { ...(await applyDecision({ user, changeId, decision, comment, session: null })), transactional: false };
    }
    let result;
    // connection.transaction(): commit if the function succeeds, roll back
    // EVERYTHING if it throws, and retry automatically on temporary conflicts.
    await mongoose.connection.transaction(async (session) => {
      result = await applyDecision({ user, changeId, decision, comment, session });
    });
    return { ...result, transactional: true };
  } catch (err) {
    // Someone else's decision (or our own earlier, half-finished one) already exists.
    if (isDuplicateKey(err) && err.keyPattern?.changeId) {
      const existing = await repairFromAudit(user.organisationId, changeId);
      throw alreadyDecided(existing?.decision ?? 'decided');
    }
    throw err;
  }
}

// ---------- Read ----------

/** Pending changes of completed comparisons in the user's organisation (the review queue). */
export async function listPendingChanges(organisationId) {
  const comparisons = await Comparison.find({
    organisationId,
    status: 'completed',
    'changes.reviewStatus': 'pending',
  })
    .sort({ createdAt: -1 })
    .populate('projectId', 'name')
    .populate('createdBy', 'name')
    .lean();

  return comparisons.flatMap((c) =>
    c.changes
      .filter((ch) => ch.reviewStatus === 'pending')
      .map((ch) => ({ comparison: c, change: ch })),
  );
}

/** The approved-changes feed: ONLY approved decisions, ONLY this organisation. */
export function listApprovedChanges(organisationId, { limit = 50 } = {}) {
  return ChangeReview.find({ organisationId, decision: 'approved' })
    .sort({ decidedAt: -1 })
    .limit(limit)
    .populate('projectId', 'name')
    .populate('reviewerId', 'name')
    .lean();
}

/** The audit history of one change (inside the user's organisation). */
export async function getChangeHistory(organisationId, changeId) {
  if (!mongoose.isValidObjectId(changeId)) throw notFound();
  const comparison = await Comparison.findOne({ organisationId, 'changes._id': changeId })
    .populate('projectId', 'name')
    .lean();
  if (!comparison) throw notFound();

  const reviews = await ChangeReview.find({ organisationId, changeId })
    .sort({ decidedAt: 1 })
    .populate('reviewerId', 'name')
    .lean();
  const change = comparison.changes.find((c) => String(c._id) === String(changeId));
  return { comparison, change, reviews };
}

// ---------- Public shapes ----------

const nameRef = (ref) =>
  ref && typeof ref === 'object' && 'name' in ref ? { id: String(ref._id), name: ref.name } : null;

export function toPublicReview(r) {
  return {
    id: String(r._id),
    changeId: String(r.changeId),
    comparisonId: String(r.comparisonId),
    project: nameRef(r.projectId),
    reviewer: nameRef(r.reviewerId),
    decision: r.decision,
    comment: r.comment,
    previousStatus: r.previousStatus,
    newStatus: r.newStatus,
    decidedAt: r.decidedAt,
    change: r.snapshot,
  };
}

export function toPublicPendingItem({ comparison: c, change: ch }) {
  return {
    changeId: String(ch._id),
    comparisonId: String(c._id),
    project: nameRef(c.projectId),
    oldVersion: c.oldVersion,
    newVersion: c.newVersion,
    comparedBy: nameRef(c.createdBy),
    comparedAt: c.completedAt ?? c.createdAt,
    summary: c.summary,
    change: {
      id: String(ch._id),
      field: ch.field,
      changeType: ch.changeType,
      oldValue: ch.oldValue,
      newValue: ch.newValue,
      oldEvidence: ch.oldEvidence,
      newEvidence: ch.newEvidence,
      source: ch.source,
      verification: ch.verification,
      affectedDepartments: ch.affectedDepartments,
      suggestedAction: ch.suggestedAction,
      impactBasis: ch.impactBasis,
      confidence: ch.confidence,
      uncertainty: ch.uncertainty,
      reviewStatus: ch.reviewStatus,
    },
  };
}
