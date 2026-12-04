// Runs a comparison of two versions of a project's document from start to finish:
//
//   1. Load both versions from MongoDB (scoped to the user's organisation + project).
//      Document text is NEVER taken from the request.
//   2. Find or start the Comparison record (one per document pair):
//        completed      -> return it again (no second AI call, no second charge)
//        pending        -> 409, someone is already running it
//        failed / stale -> retry with the same record
//   3. Analyse: deterministic field diff -> AI impact assessment -> verify the AI.
//   4. Save the whole result in ONE update (status "completed").
//      On any error, mark "failed" with a safe message and NO changes, so there
//      are never half-saved results. The uploaded documents are never touched.
import { Comparison, Document } from '../models/index.js';
import { openaiConfig, STALE_PENDING_MS } from '../config/openai.js';
import { ApiError } from '../utils/ApiError.js';
import { diffFields } from './fieldDiff.service.js';
import { analyseChangesWithAi, PROMPT_VERSION } from './changeAnalysis.service.js';
import { buildVerifiedChanges } from './evidenceVerification.service.js';
import { AiServiceError } from './openai.service.js';

const isDuplicateKey = (err) => err?.code === 11000;

// ---------- 1. Load versions ----------

async function loadVersions(organisationId, projectId, oldVersion, newVersion) {
  const docs = await Document.find({ organisationId, projectId, version: { $in: [oldVersion, newVersion] } })
    .select('projectId version content')
    .lean();

  const oldDoc = docs.find((d) => d.version === oldVersion);
  const newDoc = docs.find((d) => d.version === newVersion);
  const missing = [!oldDoc && oldVersion, !newDoc && newVersion].filter(Boolean);
  if (missing.length) {
    throw new ApiError(404, `Version ${missing.join(' and ')} not found in this project`);
  }
  // Both came from a query filtered by this projectId; double-check anyway.
  if (!oldDoc.projectId.equals(newDoc.projectId)) {
    throw new ApiError(400, 'Both versions must belong to the same project');
  }
  return { oldDoc, newDoc };
}

// ---------- 2. Find or start the comparison record ----------

async function claimForRetry(existing, user) {
  // Atomic: only succeeds if the record is still failed (or abandoned), so two
  // simultaneous retries can't both run.
  return Comparison.findOneAndUpdate(
    {
      _id: existing._id,
      $or: [{ status: 'failed' }, { status: 'pending', startedAt: { $lt: new Date(Date.now() - STALE_PENDING_MS) } }],
    },
    {
      $set: { status: 'pending', startedAt: new Date(), lastRequestedBy: user.id, error: null },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after' },
  );
}

async function findOrStart({ project, user, oldDoc, newDoc }, isSecondTry = false) {
  const key = { projectId: project._id, oldDocumentId: oldDoc._id, newDocumentId: newDoc._id };
  const existing = await Comparison.findOne({ ...key, organisationId: user.organisationId });

  if (existing?.status === 'completed') return { comparison: existing, reused: true };

  if (existing) {
    const claimed = await claimForRetry(existing, user);
    if (!claimed) {
      throw new ApiError(409, 'This comparison is already running. Please wait a moment and refresh', {
        comparisonId: String(existing._id),
        code: 'COMPARISON_IN_PROGRESS',
        retryable: true,
      });
    }
    return { comparison: claimed, reused: false };
  }

  try {
    const created = await Comparison.create({
      ...key,
      organisationId: user.organisationId,
      oldVersion: oldDoc.version,
      newVersion: newDoc.version,
      status: 'pending',
      createdBy: user.id,
      lastRequestedBy: user.id,
    });
    return { comparison: created, reused: false };
  } catch (err) {
    // Another identical request created it a split second earlier: use that one.
    if (isDuplicateKey(err) && !isSecondTry) return findOrStart({ project, user, oldDoc, newDoc }, true);
    throw err;
  }
}

// ---------- 3. Analyse (no database writes here) ----------

async function analyse(oldDoc, newDoc) {
  const fieldDiff = diffFields(oldDoc.content, newDoc.content);

  // Identical text: nothing to ask the AI, so there is no cost.
  if (oldDoc.content === newDoc.content) {
    return {
      summary: 'The two versions contain identical text. No changes were found.',
      changes: [],
      unchangedFields: fieldDiff.unchangedFields,
      warnings: [],
      aiModel: null,
      promptVersion: null,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  // Keep cost and context size bounded: refuse BEFORE calling the API.
  const totalChars = oldDoc.content.length + newDoc.content.length;
  if (totalChars > openaiConfig.maxInputChars) {
    throw new AiServiceError(
      'INPUT_TOO_LARGE',
      `These versions are too long for AI comparison (${totalChars.toLocaleString('en')} characters; limit ${openaiConfig.maxInputChars.toLocaleString('en')})`,
      413,
      false,
    );
  }

  const ai = await analyseChangesWithAi({ oldDoc, newDoc, fieldDiff });
  const { changes, warnings } = buildVerifiedChanges({
    fieldDiff,
    ai: ai.data,
    oldText: oldDoc.content,
    newText: newDoc.content,
  });

  return {
    summary: changes.length ? ai.data.summary : `No changes were found. ${ai.data.summary}`.trim(),
    changes,
    unchangedFields: fieldDiff.unchangedFields,
    warnings,
    aiModel: ai.model,
    promptVersion: PROMPT_VERSION,
    usage: ai.usage,
  };
}

// ---------- 4. Public functions ----------

export async function compareVersions({ project, user, oldVersion, newVersion }) {
  const { oldDoc, newDoc } = await loadVersions(user.organisationId, project._id, oldVersion, newVersion);
  const { comparison, reused } = await findOrStart({ project, user, oldDoc, newDoc });
  if (reused) return { comparison, reused: true };

  try {
    const result = await analyse(oldDoc, newDoc);
    comparison.set({ ...result, status: 'completed', completedAt: new Date(), error: null });
    await comparison.save(); // validates every change before anything is written
    return { comparison, reused: false };
  } catch (err) {
    const failure =
      err instanceof AiServiceError
        ? err
        : new AiServiceError('COMPARISON_FAILED', 'The comparison could not be completed. Please try again', 500, true);
    if (!(err instanceof AiServiceError)) console.error('Comparison failed:', err);

    // Record the failure. If even this fails (database down), the record stays
    // "pending" and becomes retryable once it is stale.
    await Comparison.updateOne(
      { _id: comparison._id },
      {
        $set: {
          status: 'failed',
          summary: null,
          changes: [],
          warnings: [],
          completedAt: null,
          error: { code: failure.code, message: failure.message, retryable: failure.retryable, occurredAt: new Date() },
        },
      },
    ).catch((dbErr) => console.error('Could not record comparison failure:', dbErr.message));

    throw new ApiError(failure.httpStatus, failure.message, {
      comparisonId: String(comparison._id),
      code: failure.code,
      retryable: failure.retryable,
    });
  }
}

export function listComparisons(organisationId, projectId) {
  return Comparison.find({ organisationId, projectId })
    .sort({ createdAt: -1 })
    .select('-changes.oldEvidence -changes.newEvidence -changes.uncertainty -changes.suggestedAction')
    .populate('createdBy', 'name')
    .lean();
}

export async function getComparison(organisationId, projectId, comparisonId) {
  const notFound = new ApiError(404, 'Comparison not found');
  if (!/^[a-f\d]{24}$/i.test(String(comparisonId))) throw notFound;
  const comparison = await Comparison.findOne({ _id: comparisonId, organisationId, projectId })
    .populate('createdBy', 'name')
    .lean();
  if (!comparison) throw notFound;
  return comparison;
}

// The only comparison shape sent to the browser (no organisationId, no prompt).
export function toPublicComparison(c, { includeChanges = true } = {}) {
  const creator = c.createdBy && typeof c.createdBy === 'object' && 'name' in c.createdBy ? c.createdBy : null;
  const changes = c.changes ?? [];
  return {
    id: String(c._id),
    projectId: String(c.projectId),
    oldVersion: c.oldVersion,
    newVersion: c.newVersion,
    oldDocumentId: String(c.oldDocumentId),
    newDocumentId: String(c.newDocumentId),
    status: c.status,
    summary: c.summary,
    changeCount: changes.length,
    unverifiedCount: changes.filter((ch) => ch.verification?.status === 'unverified').length,
    ...(includeChanges && {
      changes: changes.map((ch) => ({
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
        reviewedAt: ch.reviewedAt ?? null,
        reviewComment: ch.reviewComment ?? null,
      })),
      unchangedFields: c.unchangedFields,
      warnings: c.warnings,
    }),
    aiModel: c.aiModel,
    usage: c.usage,
    attempts: c.attempts,
    error: c.error ? { code: c.error.code, message: c.error.message, retryable: c.error.retryable } : null,
    createdBy: creator ? { id: String(creator._id), name: creator.name } : null,
    createdAt: c.createdAt,
    completedAt: c.completedAt,
  };
}
