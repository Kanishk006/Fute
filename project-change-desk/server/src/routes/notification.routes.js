// /api/notifications: in-app notifications of the logged-in user only.
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getMyNotifications, readNotification, readAllNotifications } from '../controllers/notification.controller.js';

const router = Router();
router.use(authenticate);

router.get('/', getMyNotifications);
router.post('/read-all', readAllNotifications); // before /:notificationId so it isn't read as an id
router.post('/:notificationId/read', readNotification);

export default router;
