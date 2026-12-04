// Comparison endpoints. Before these run: authenticate (req.user),
// loadProject (req.project, scoped to req.user's organisation), and for POST
// requireRole('designer') + validate(compareSchema).
import {
  compareVersions,
  listComparisons,
  getComparison,
  toPublicComparison,
} from '../services/comparison.service.js';

// POST /api/projects/:projectId/compare   { oldVersion, newVersion }
export async function createComparison(req, res) {
  const { oldVersion, newVersion } = req.body;
  const { comparison, reused } = await compareVersions({
    project: req.project,
    user: req.user,
    oldVersion,
    newVersion,
  });
  const populated = await comparison.populate('createdBy', 'name');
  // 201 = new result created; 200 = an existing completed result was returned (no AI call).
  res.status(reused ? 200 : 201).json({
    success: true,
    reused,
    comparison: toPublicComparison(populated.toObject()),
  });
}

// GET /api/projects/:projectId/comparisons
export async function listProjectComparisons(req, res) {
  const comparisons = await listComparisons(req.user.organisationId, req.project._id);
  res.status(200).json({
    success: true,
    count: comparisons.length,
    comparisons: comparisons.map((c) => toPublicComparison(c, { includeChanges: false })),
  });
}

// GET /api/projects/:projectId/comparisons/:comparisonId
export async function getProjectComparison(req, res) {
  const comparison = await getComparison(req.user.organisationId, req.project._id, req.params.comparisonId);
  res.status(200).json({ success: true, comparison: toPublicComparison(comparison) });
}
