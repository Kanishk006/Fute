import {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  toPublicNotification,
} from '../services/notification.service.js';

// GET /api/notifications   -> the logged-in user's own notifications
export async function getMyNotifications(req, res) {
  const { items, unreadCount } = await listNotifications(req.user);
  res.status(200).json({
    success: true,
    unreadCount,
    count: items.length,
    notifications: items.map(toPublicNotification),
  });
}

// POST /api/notifications/read-all   -> marks all of YOUR unread notifications as read
export async function readAllNotifications(req, res) {
  const updated = await markAllNotificationsRead(req.user);
  res.status(200).json({ success: true, updated });
}

// POST /api/notifications/:notificationId/read
export async function readNotification(req, res) {
  const notification = await markNotificationRead(req.user, req.params.notificationId);
  res.status(200).json({ success: true, notification: toPublicNotification(notification) });
}
