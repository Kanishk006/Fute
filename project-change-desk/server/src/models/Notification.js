// An in-app notification for ONE user (no email or external services).
// Created when a change is approved; the recipient can mark it as read.
import mongoose from 'mongoose';
import { DEPARTMENTS } from '../config/departments.js';

export const NOTIFICATION_TYPES = ['change-approved'];

const notificationSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },

    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    comparisonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Comparison', required: true },
    changeId: { type: mongoose.Schema.Types.ObjectId, required: true },
    reviewId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChangeReview', required: true },

    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 1000 },
    // Departments the change affects. `reason` says why THIS user was notified.
    departments: { type: [{ type: String, enum: DEPARTMENTS }], default: [] },
    reason: { type: String, enum: ['affected-department', 'comparison-author'], required: true },

    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// No duplicates: a user gets at most ONE notification of a type for a change.
notificationSchema.index({ recipientId: 1, changeId: 1, type: 1 }, { unique: true });
// "My notifications, newest first" (and the unread count).
notificationSchema.index({ organisationId: 1, recipientId: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
