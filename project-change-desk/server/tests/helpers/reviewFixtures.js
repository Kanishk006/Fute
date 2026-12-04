// Builds completed comparisons with pending changes directly in the test
// database (mock data, no OpenAI involved).
let counter = 0;

export function mockChange(field, oldValue, newValue, affectedDepartments = ['Marketing'], extra = {}) {
  return {
    field,
    changeType: 'modified',
    oldValue,
    newValue,
    oldEvidence: `${field}: ${oldValue}`,
    newEvidence: `${field}: ${newValue}`,
    source: 'deterministic',
    verification: { oldEvidenceFound: true, newEvidenceFound: true, valuesMatchEvidence: true, status: 'verified' },
    affectedDepartments,
    suggestedAction: `Update materials for ${field.toLowerCase()}`,
    impactBasis: 'inferred',
    confidence: 0.9,
    uncertainty: null,
    ...extra,
  };
}

/** A new project in `org` with v1 + v2 documents and a COMPLETED comparison holding `changes`. */
export async function createReviewableComparison(models, { org, designer, changes, status = 'completed' }) {
  const { Project, Document, Comparison } = models;
  counter += 1;
  const project = await Project.create({ name: `Review Project ${counter}`, organisationId: org._id });
  const docs = [];
  for (const version of [1, 2]) {
    docs.push(
      await Document.create({
        projectId: project._id,
        organisationId: org._id,
        version,
        fileName: `brief-v${version}.txt`,
        content:
          changes.map((c) => (version === 1 ? c.oldEvidence : c.newEvidence)).join('. ') || `Brief version ${version}`,
        uploadedBy: designer._id,
      }),
    );
  }
  const comparison = await Comparison.create({
    organisationId: org._id,
    projectId: project._id,
    oldDocumentId: docs[0]._id,
    oldVersion: 1,
    newDocumentId: docs[1]._id,
    newVersion: 2,
    status,
    summary: 'Mock comparison for review tests.',
    changes: status === 'completed' ? changes : [],
    aiModel: 'mock',
    createdBy: designer._id,
    completedAt: status === 'completed' ? new Date() : null,
  });
  return { project, comparison, changeIds: comparison.changes.map((c) => String(c._id)) };
}
