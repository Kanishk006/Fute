// Mounted at /api/projects/:projectId (see project.routes.js).
//   POST /compare                      designer only: run an AI comparison
//   GET  /comparisons                  any role: list past comparisons
//   GET  /comparisons/:comparisonId    any role: one comparison with its changes
import { Router } from 'express';
import { ROLES } from '../config/roles.js';
import { loadProject } from '../middleware/loadProject.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { compareSchema } from '../validators/comparison.schemas.js';
import {
  createComparison,
  listProjectComparisons,
  getProjectComparison,
} from '../controllers/comparison.controller.js';

const router = Router({ mergeParams: true });

router.post('/compare', loadProject, requireRole(ROLES.DESIGNER), validate(compareSchema), createComparison);
router.get('/comparisons', loadProject, listProjectComparisons);
router.get('/comparisons/:comparisonId', loadProject, getProjectComparison);

export default router;
