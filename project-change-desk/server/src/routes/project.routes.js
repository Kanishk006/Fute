import { Router } from 'express';
import { listProjects } from '../controllers/project.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import documentRoutes from './document.routes.js';
import comparisonRoutes from './comparison.routes.js';

const router = Router();

// Every project route requires a logged-in user. Any role may list its own
// organisation's projects; role-specific routes add requireRole(...).
router.use(authenticate);

router.get('/', listProjects);
router.use('/:projectId/documents', documentRoutes);
router.use('/:projectId', comparisonRoutes); // /compare and /comparisons

export default router;
