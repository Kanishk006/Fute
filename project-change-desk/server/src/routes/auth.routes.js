import { Router } from 'express';
import { login, getMe } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { loginSchema } from '../validators/auth.schemas.js';

const router = Router();

router.post('/login', validate(loginSchema), login); // public
router.get('/me', authenticate, getMe); // logged-in users only

export default router;
