// The single place where every feature's router is mounted under /api.
import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import projectRoutes from './project.routes.js';
import changeRoutes from './change.routes.js';
import notificationRoutes from './notification.routes.js';
import userRoutes from './user.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/projects', projectRoutes);
router.use('/changes', changeRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', userRoutes);

export default router;
