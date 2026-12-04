// /api/users: department administration. ADMIN role only, own organisation only.
// There is deliberately NO endpoint for changing roles, organisations or one's
// own profile: admin accounts are created with `npm run create-admin`.
import { Router } from 'express';
import { ROLES } from '../config/roles.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { setDepartmentSchema } from '../validators/user.schemas.js';
import { listUsers, updateDepartment } from '../controllers/user.controller.js';

const router = Router();
router.use(authenticate, requireRole(ROLES.ADMIN));

router.get('/', listUsers);
router.patch('/:userId/department', validate(setDepartmentSchema), updateDepartment);

export default router;
