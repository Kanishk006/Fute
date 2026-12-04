// Combines the deterministic changes with the AI's assessment and CHECKS the
// AI against the original text. Nothing the AI says is accepted on trust:
//
// - Deterministic changes: values and evidence come from the text. The AI only
//   adds departments/action/confidence. A missing assessment is flagged, not invented.
// - AI-only changes: kept, but their quotes are checked against both documents.
//   Anything that can't be found is marked "unverified" with an explanation.
//   It is never silently dropped.
// - Contradictions (the AI says a field changed, the deterministic diff says it
//   didn't) are flagged as well.
import { normalise } from './fieldDiff.service.js';

const unique = (list) => [...new Set(list)];

function containsText(haystack, needle) {
  if (!needle || !String(needle).trim()) return false;
  return normalise(haystack).includes(normalise(needle));
}

function joinNotes(...notes) {
  const text = notes.filter(Boolean).join(' ');
  return text || null;
}

function verifyEvidence({ oldValue, newValue, oldEvidence, newEvidence, changeType }, oldText, newText) {
  const needsOld = changeType !== 'added';
  const needsNew = changeType !== 'removed';

  const oldEvidenceFound = needsOld ? containsText(oldText, oldEvidence) : true;
  const newEvidenceFound = needsNew ? containsText(newText, newEvidence) : true;
  const valuesMatchEvidence =
    (!needsOld || containsText(oldEvidence, oldValue)) &&
    (!needsNew || containsText(newEvidence, newValue)) &&
    !(needsOld && needsNew && normalise(oldValue) === normalise(newValue));

  const problems = [];
  if (!oldEvidenceFound) problems.push('The quoted old evidence was not found in the old version.');
  if (!newEvidenceFound) problems.push('The quoted new evidence was not found in the new version.');
  if (!valuesMatchEvidence) problems.push('The old/new values do not match the quoted evidence, or are identical.');

  return {
    verification: {
      oldEvidenceFound,
      newEvidenceFound,
      valuesMatchEvidence,
      status: problems.length === 0 ? 'verified' : 'unverified',
    },
    problems,
  };
}

/**
 * @returns {{ changes: object[], warnings: string[] }}
 */
export function buildVerifiedChanges({ fieldDiff, ai, oldText, newText }) {
  const warnings = [];
  const changes = [];

  // Index the AI's assessments by changeId.
  const assessments = new Map();
  for (const a of ai.assessments) {
    if (!fieldDiff.changes.some((c) => c.id === a.changeId)) {
      warnings.push(`The AI assessed an unknown change id "${a.changeId}"; it was ignored.`);
    } else if (assessments.has(a.changeId)) {
      warnings.push(`The AI assessed change ${a.changeId} more than once; only the first assessment was used.`);
    } else {
      assessments.set(a.changeId, a);
    }
  }

  // 1) Deterministic changes, plus the AI's impact assessment.
  for (const change of fieldDiff.changes) {
    const a = assessments.get(change.id);
    const { verification, problems } = verifyEvidence(change, oldText, newText);
    const sideNote =
      change.changeType === 'added'
        ? 'This field does not exist in the old version.'
        : change.changeType === 'removed'
          ? 'This field no longer exists in the new version.'
          : null;

    changes.push({
      field: change.field,
      changeType: change.changeType,
      oldValue: change.oldValue,
      newValue: change.newValue,
      oldEvidence: change.oldEvidence,
      newEvidence: change.newEvidence,
      source: 'deterministic',
      verification,
      affectedDepartments: a ? unique(a.affectedDepartments) : [],
      suggestedAction: a?.suggestedAction ?? null,
      impactBasis: a?.impactBasis ?? 'inferred',
      confidence: a?.confidence ?? null,
      uncertainty: joinNotes(
        a ? a.uncertainty : 'The AI did not assess the impact of this change; departments and action need manual review.',
        sideNote,
        ...problems,
      ),
    });
  }

  // 2) Changes only the AI noticed: verify every claim against the text.
  const knownFields = new Set(fieldDiff.changes.map((c) => normalise(c.field)));
  const unchangedFields = new Set(fieldDiff.unchangedFields.map(normalise));

  for (const extra of ai.additionalChanges) {
    const key = normalise(extra.field);
    if (knownFields.has(key)) {
      warnings.push(`The AI reported "${extra.field}" again as an additional change; the verified version above was kept.`);
      continue;
    }
    knownFields.add(key);

    const { verification, problems } = verifyEvidence({ ...extra, changeType: 'modified' }, oldText, newText);
    const contradiction = unchangedFields.has(key)
      ? `The exact text comparison found "${extra.field}" UNCHANGED, which contradicts this AI claim.`
      : null;
    if (contradiction) verification.status = 'unverified';
    if (verification.status === 'unverified') {
      warnings.push(`AI-reported change "${extra.field}" could not be verified against the documents. Check it manually.`);
    }

    changes.push({
      field: extra.field,
      changeType: 'modified',
      oldValue: extra.oldValue,
      newValue: extra.newValue,
      oldEvidence: extra.oldEvidence,
      newEvidence: extra.newEvidence,
      source: 'ai',
      verification,
      affectedDepartments: unique(extra.affectedDepartments),
      suggestedAction: extra.suggestedAction,
      impactBasis: extra.impactBasis,
      confidence: extra.confidence,
      uncertainty: joinNotes(
        extra.uncertainty,
        'Detected by AI only, not by exact field comparison.',
        contradiction,
        ...problems,
      ),
    });
  }

  for (const label of fieldDiff.ambiguousFields) {
    warnings.push(`"${label}" appears more than once in a version, so it was not compared automatically.`);
  }

  return { changes, warnings };
}
