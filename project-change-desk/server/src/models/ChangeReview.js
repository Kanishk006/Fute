// A ChangeReview is the AUDIT RECORD of one decision on one change:
// who approved/rejected it, when, why, and what exactly was decided on.
//
// - Append-only: records are inserted, never updated or deleted through Mongoose.
// - One decision per change: a unique index on changeId means the database
//   itself refuses a second decision, even if two reviewers click at the same time.
// - It is also the source of truth for the "approved changes" feed.
import mongoose from 'mongoose';
import { DEPARTMENTS } from '../config/departments.js';

export const DECISIONS = ['approved', 'rejected'];

const changeReviewSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    comparisonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Comparison', required: true },
    changeId: { type: mongoose.Schema.Types.ObjectId, required: true }, // _id of comparison.changes[n]
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    decision: { type: String, enum: DECISIONS, required: true },
    comment: { type: String, default: null, maxlength: 1000 },
    previousStatus: { type: String, enum: ['pending'], required: true },
    newStatus: { type: String, enum: DECISIONS, required: true },
    decidedAt: { type: Date, required: true, default: Date.now },

    // A snapshot of WHAT was decided on, so the history stays meaningful even
    // if the comparison is ever reprocessed. Small fields only; no document text.
    snapshot: {
      field: { type: String, required: true },
      changeType: { type: String },
      oldValue: { type: String, default: null },
      newValue: { type: String, default: null },
      oldVersion: { type: Number },
      newVersion: { type: Number },
      affectedDepartments: { type: [{ type: String, enum: DEPARTMENTS }], default: [] },
      suggestedAction: { type: String, default: null },
      impactBasis: { type: String },
      verificationStatus: { type: String },
      source: { type: String },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

changeReviewSchema.path('newStatus').validate(function matchesDecision(v) {
  return v === this.decision;
}, 'newStatus must equal the decision');

// One final decision per change (also the concurrency guard).
changeReviewSchema.index({ changeId: 1 }, { unique: true });
// Approved feed: "approved decisions in organisation O, newest first".
changeReviewSchema.index({ organisationId: 1, decision: 1, decidedAt: -1 });
// "Decisions made by reviewer R".
changeReviewSchema.index({ organisationId: 1, reviewerId: 1, decidedAt: -1 });

// Append-only: block edits and deletes through Mongoose.
const APPEND_ONLY = 'Review history is append-only and cannot be modified or deleted';
changeReviewSchema.pre('save', function preventResave() {
  if (!this.isNew) throw new Error(APPEND_ONLY);
});
changeReviewSchema.pre(
  [
    'updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace',
    'deleteOne', 'deleteMany', 'findOneAndDelete',
  ],
  function preventChanges() {
    throw new Error(APPEND_ONLY);
  },
);

export const ChangeReview = mongoose.model('ChangeReview', changeReviewSchema);
export default ChangeReview;
