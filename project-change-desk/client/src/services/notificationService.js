import api from './api.js';

// GET /api/notifications -> { notifications, unreadCount } for the logged-in user
export async function getNotifications() {
  const { data } = await api.get('/notifications');
  return { notifications: data.notifications, unreadCount: data.unreadCount };
}

// POST /api/notifications/:id/read
export async function markNotificationRead(notificationId) {
  const { data } = await api.post(`/notifications/${encodeURIComponent(notificationId)}/read`);
  return data.notification;
}

// POST /api/notifications/read-all -> how many were marked
export async function markAllNotificationsRead() {
  const { data } = await api.post('/notifications/read-all');
  return data.updated;
}
