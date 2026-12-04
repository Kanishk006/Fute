// /api/changes: the approval workflow. Every route needs a logged-in user;
// every query is scoped to req.user.organisationId inside the service.
import { Router } from 'express';
import { ROLES } from '../config/roles.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { approveSchema, rejectSchema } from '../validators/review.schemas.js';
import {
  approveChange,
  rejectChange,
  getPendingChanges,
  getApprovedChanges,
  getHistory,
} from '../controllers/review.controller.js';

const router = Router();
router.use(authenticate);

// Read: any role in the organisation (designers/marketing can see review status).
router.get('/pending', getPendingChanges);
router.get('/approved', getApprovedChanges);
router.get('/:changeId/history', getHistory);

// Decide: reviewers only. The role is checked before the body is validated.
router.post('/:changeId/approve', requireRole(ROLES.REVIEWER), validate(approveSchema), approveChange);
router.post('/:changeId/reject', requireRole(ROLES.REVIEWER), validate(rejectSchema), rejectChange);

export default router;
