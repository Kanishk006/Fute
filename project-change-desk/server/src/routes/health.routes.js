// Routes map a URL + HTTP method to a controller function.
import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';

const router = Router();

router.get('/', getHealth); // GET /api/health

export default router;
