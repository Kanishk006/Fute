// In-app notifications.
//
// notifyApproval() is IDEMPOTENT: it uses "upsert" writes keyed on
// (recipient, change, type). Running it twice never creates a second
// notification. That makes it safe to repeat after a partial failure.
import mongoose from 'mongoose';
import { DEPARTMENTS } from '../config/departments.js';
import { Notification, Project, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const unique = (list) => [...new Set(list)];

/**
 * Who hears about an approved change (ALWAYS within the same organisation):
 *  - users whose DEPARTMENT is one of the change's affected departments
 *    (works for all six departments; unassigned users have no department)
 *  - the designer who ran the comparison
 * The reviewer who approved it is not notified about their own decision.
 * Each user appears ONCE in the query result, so a change affecting several
 * departments (or a designer who is also in an affected department) still
 * produces exactly one notification per user. The unique index
 * { recipientId, changeId, type } guarantees it at database level too.
 *
 * @returns {Promise<number>} how many NEW notifications were created
 */
export async function notifyApproval({ comparison, change, review, session = null }) {
  const organisationId = comparison.organisationId;
  const departments = unique(change.affectedDepartments ?? []).filter((d) => DEPARTMENTS.includes(d));

  // Sequential on purpose: operations inside one transaction must not run in parallel.
  const recipients = await User.find({
    organisationId, // never another organisation's users
    _id: { $ne: review.reviewerId },
    $or: [{ department: { $in: departments } }, { _id: comparison.createdBy }],
  })
    .select('_id department')
    .session(session)
    .lean();
  const project = await Project.findOne({ _id: comparison.projectId, organisationId })
    .select('name')
    .session(session)
    .lean();
  if (recipients.length === 0) return 0;

  const projectName = project?.name ?? 'A project';
  const values = change.changeType === 'modified' ? ` (${change.oldValue} → ${change.newValue})` : '';

  const operations = recipients.map((user) => ({
    updateOne: {
      filter: { recipientId: user._id, changeId: change._id, type: 'change-approved' },
      // $setOnInsert: only written when the notification is NEW; an existing one is left untouched.
      update: {
        $setOnInsert: {
          organisationId,
          recipientId: user._id,
          type: 'change-approved',
          projectId: comparison.projectId,
          comparisonId: comparison._id,
          changeId: change._id,
          reviewId: review._id,
          title: `${projectName}: change approved`,
          message: `"${change.field}" change approved${values}.${
            change.suggestedAction ? ` Suggested action: ${change.suggestedAction}` : ''
          }`.slice(0, 1000),
          departments,
          reason: departments.includes(user.department) ? 'affected-department' : 'comparison-author',
          readAt: null,
        },
      },
      upsert: true,
    },
  }));

  const result = await Notification.bulkWrite(operations, { session, ordered: true });
  return result.upsertedCount ?? 0;
}

export async function listNotifications(user, { limit = 50 } = {}) {
  const filter = { organisationId: user.organisationId, recipientId: user.id };
  const [items, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit).populate('projectId', 'name').lean(),
    Notification.countDocuments({ ...filter, readAt: null }),
  ]);
  return { items, unreadCount };
}

export async function markNotificationRead(user, notificationId) {
  const notFound = new ApiError(404, 'Notification not found');
  if (!mongoose.isValidObjectId(notificationId)) throw notFound;
  // Only YOUR notification in YOUR organisation; readAt is set once and kept.
  const filter = { _id: notificationId, organisationId: user.organisationId, recipientId: user.id };
  await Notification.updateOne({ ...filter, readAt: null }, { $set: { readAt: new Date() } });
  const notification = await Notification.findOne(filter).populate('projectId', 'name').lean();
  if (!notification) throw notFound;
  return notification;
}

// Marks ALL of the user's own unread notifications as read. Scoped by
// organisation + recipient, so it can never touch anyone else's.
export async function markAllNotificationsRead(user) {
  const result = await Notification.updateMany(
    { organisationId: user.organisationId, recipientId: user.id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return result.modifiedCount ?? 0;
}

export function toPublicNotification(n) {
  const project = n.projectId && typeof n.projectId === 'object' && 'name' in n.projectId ? n.projectId : null;
  return {
    id: String(n._id),
    type: n.type,
    title: n.title,
    message: n.message,
    departments: n.departments,
    reason: n.reason,
    project: project ? { id: String(project._id), name: project.name } : { id: String(n.projectId), name: null },
    comparisonId: String(n.comparisonId),
    changeId: String(n.changeId),
    read: Boolean(n.readAt),
    readAt: n.readAt,
    createdAt: n.createdAt,
  };
}
