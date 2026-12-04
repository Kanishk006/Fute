// A Comparison is the result of comparing TWO versions of one project's
// document. It stores references to the documents (not their text) and the
// structured list of changes found.
//
// One record per (project, old document, new document). A failed comparison is
// retried by reusing the same record, so there are never duplicates.
import mongoose from 'mongoose';
import { DEPARTMENTS } from '../config/departments.js';

const verificationSchema = new mongoose.Schema(
  {
    oldEvidenceFound: { type: Boolean, required: true },
    newEvidenceFound: { type: Boolean, required: true },
    valuesMatchEvidence: { type: Boolean, required: true },
    status: { type: String, enum: ['verified', 'unverified'], required: true },
  },
  { _id: false },
);

// One detected change. Each gets its own _id so a later approval step can
// approve or reject changes individually.
const changeSchema = new mongoose.Schema({
  field: { type: String, required: true, trim: true, maxlength: 200 },
  changeType: { type: String, enum: ['modified', 'added', 'removed'], required: true },
  oldValue: { type: String, default: null },
  newValue: { type: String, default: null },
  oldEvidence: { type: String, default: null }, // exact quote from the old version
  newEvidence: { type: String, default: null }, // exact quote from the new version
  // 'deterministic' = found by exact text comparison; 'ai' = suggested by the model only
  source: { type: String, enum: ['deterministic', 'ai'], required: true },
  verification: { type: verificationSchema, required: true },
  affectedDepartments: { type: [{ type: String, enum: DEPARTMENTS }], default: [] },
  suggestedAction: { type: String, default: null, maxlength: 1000 },
  // 'direct' = the document states the impact; 'inferred' = the AI's interpretation
  impactBasis: { type: String, enum: ['direct', 'inferred'], required: true },
  // The AI's self-reported confidence in the IMPACT assessment. Not proof of anything.
  confidence: { type: Number, min: 0, max: 1, default: null },
  uncertainty: { type: String, default: null, maxlength: 3000 },
  // Review state. Changed ONLY by services/review.service.js, together with a
  // ChangeReview audit record. pending -> approved | rejected, and then final.
  reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  // Copies of the latest decision for quick display. The full, append-only
  // history lives in the ChangeReview collection.
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  reviewComment: { type: String, default: null, maxlength: 1000 },
});

const comparisonSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    oldDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
    oldVersion: { type: Number, required: true, min: 1 },
    newDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
    newVersion: { type: Number, required: true, min: 1 },

    // pending -> completed | failed.  failed -> pending again on retry.
    status: { type: String, enum: ['pending', 'completed', 'failed'], required: true, default: 'pending' },
    summary: { type: String, default: null, maxlength: 3000 },
    changes: { type: [changeSchema], default: [] },
    unchangedFields: { type: [String], default: [] },
    warnings: { type: [String], default: [] }, // problems found while verifying the AI output

    aiModel: { type: String, default: null }, // null when no AI call was needed (identical texts)
    promptVersion: { type: String, default: null },
    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
    },

    attempts: { type: Number, default: 1, min: 1 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastRequestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    error: {
      type: new mongoose.Schema(
        {
          code: { type: String, required: true },
          message: { type: String, required: true }, // safe, user-facing text only
          retryable: { type: Boolean, required: true },
          occurredAt: { type: Date, default: Date.now },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true }, // createdAt / updatedAt
);

comparisonSchema.path('newVersion').validate(function newerThanOld(v) {
  return v > this.oldVersion;
}, 'newVersion must be greater than oldVersion');

// One comparison per pair of documents in a project. Also stops two identical
// requests at the same moment from both calling the AI.
comparisonSchema.index({ projectId: 1, oldDocumentId: 1, newDocumentId: 1 }, { unique: true });
// "Comparisons of project P in organisation O, newest first".
comparisonSchema.index({ organisationId: 1, projectId: 1, createdAt: -1 });
// Review queue: "completed comparisons in organisation O that still have pending changes".
// Also used to find a change by its id within an organisation.
comparisonSchema.index({ organisationId: 1, 'changes._id': 1 });
comparisonSchema.index({ organisationId: 1, status: 1, 'changes.reviewStatus': 1 });

export const Comparison = mongoose.model('Comparison', comparisonSchema);
export default Comparison;
