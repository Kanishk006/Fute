# Approval workflow

After an AI comparison, every detected change starts as **pending**. A **reviewer** in the same
organisation approves or rejects each change individually. Approved changes appear in the
**approved feed** and trigger **in-app notifications**. Every decision is recorded in an
**append-only audit history**.

```
comparison completed
   └─ change (pending) ──approve──▶ approved ──▶ approved feed + notifications
                        └─reject (comment required)──▶ rejected (no feed, no notifications)
   approved / rejected are FINAL: any further decision → 409
```

## Who can do what

| Action | Reviewer | Designer | Marketing |
| --- | --- | --- | --- |
| See the review queue, change status and history | ✅ | ✅ | ✅ |
| See the approved feed | ✅ | ✅ | ✅ |
| Approve / reject a change | ✅ (own organisation only) | ❌ 403 | ❌ 403 |
| See their own notifications | ✅ | ✅ | ✅ |

All checks are made **on the server**. The UI hides the Approve/Reject buttons for non-reviewers
only for convenience. The organisation always comes from the logged-in user in the database
(`req.user.organisationId`), never from the request. A body containing `organisationId`,
`reviewerId` or anything other than `comment` is rejected with `400`. A change from another
organisation answers `404 Change not found`, exactly like a change id that doesn't exist, even
when the caller knows the real MongoDB id.

## API

All endpoints need `Authorization: Bearer <token>`.

| Method | Endpoint | Who | Notes |
| --- | --- | --- | --- |
| GET | `/api/changes/pending` | any role | Review queue: pending changes of completed comparisons, with project, versions, evidence, departments, action, impact basis, confidence and verification |
| POST | `/api/changes/:changeId/approve` | reviewer | Body `{ "comment"?: string }` (optional, ≤ 1000 chars) |
| POST | `/api/changes/:changeId/reject` | reviewer | Body `{ "comment": string }`, **required**, 1–1000 chars after trimming |
| GET | `/api/changes/:changeId/history` | any role | Audit trail of one change |
| GET | `/api/changes/approved?limit=50` | any role | Approved feed, newest first (`limit` 1–100) |
| GET | `/api/notifications` | any role | Your own notifications + `unreadCount` |
| POST | `/api/notifications/:notificationId/read` | owner | Mark one of **your** notifications as read |

`:changeId` is the `id` of an entry in a comparison's `changes` list (shown in the comparison
and review-queue responses).

Approve/reject response:

```json
{
  "success": true,
  "review": {
    "id": "6652…", "changeId": "6651…", "comparisonId": "6650…",
    "project": { "id": "664f…", "name": "Cedar Heights" },
    "reviewer": { "id": "664e…", "name": "Alpha Reviewer" },
    "decision": "approved", "comment": "Matches the client brief",
    "previousStatus": "pending", "newStatus": "approved",
    "decidedAt": "2026-12-04T14:00:00.000Z",
    "change": { "field": "Entrance facade", "oldValue": "limestone", "newValue": "terracotta", "oldVersion": 1, "newVersion": 2, "affectedDepartments": ["Design", "Marketing"], "...": "..." }
  },
  "notificationsCreated": 2
}
```

| Status | When |
| --- | --- |
| `400` | invalid comment (missing on reject, too long, not text, control characters), extra body fields, malformed JSON, bad `limit` |
| `401` / `403` | not logged in / not a reviewer |
| `404` | malformed id, unknown change, change of another organisation, or change of a comparison that isn't completed |
| `409` | the change was already approved or rejected (`details.reviewStatus` says which) |

## Data model

### `changereviews` collection: the audit history (`models/ChangeReview.js`)

| Field | Notes |
| --- | --- |
| `changeId` | `_id` of the change inside the comparison. **Unique index**: one decision per change |
| `reviewerId`, `organisationId`, `projectId`, `comparisonId` | references |
| `decision` | `approved` / `rejected` |
| `comment` | optional for approvals, required for rejections |
| `previousStatus` → `newStatus` | always `pending` → the decision |
| `decidedAt`, `createdAt` | timestamps |
| `snapshot` | what was decided on: field, old/new values, versions, departments, suggested action, impact basis, verification status, source |

- **Append-only:** Mongoose hooks block `save()` on existing records and every update or delete
  query, so history can't be silently overwritten through the application.
- Indexes: `{ changeId }` unique; `{ organisationId, decision, decidedAt: -1 }` for the feed;
  `{ organisationId, reviewerId, decidedAt: -1 }`.
- The **approved feed reads only this collection with `decision: "approved"`**, so pending
  changes (no record) and rejected changes can never appear in it.

### `notifications` collection (`models/Notification.js`)

`organisationId`, `recipientId`, `type` (`change-approved`), `projectId`, `comparisonId`,
`changeId`, `reviewId`, `title`, `message`, `departments`, `reason`
(`affected-department` / `comparison-author`), `readAt`, timestamps.

- **Unique index `{ recipientId, changeId, type }`:** a user can never get two notifications for
  the same approved change.
- `{ organisationId, recipientId, createdAt: -1 }` for "my notifications".

### Changes to `comparisons` (`models/Comparison.js`)

Each change gained `reviewedBy`, `reviewedAt` and `reviewComment`: a quick-display copy of the
decision next to the existing `reviewStatus`. New indexes: `{ organisationId, 'changes._id' }`
and `{ organisationId, status, 'changes.reviewStatus' }` for finding a change and building the
queue. Mongoose creates missing indexes when the server starts; this only **adds** indexes and
doesn't modify existing documents.

## Who gets notified

When a change is **approved** (never when rejected), notifications go to users **in the same
organisation** who are:

1. whose **department** (`User.department`) is one of the change's affected departments (all six
   departments), and
2. the **designer who ran the comparison**.

The approving reviewer is not notified about their own decision, and each user gets at most one
notification per change. Departments are set on the server (`npm run set-department`). See
[DEPARTMENTS.md](DEPARTMENTS.md) for the department model, defaults and migration.

Example: approving *Sales gallery opening* (departments Sales, Marketing, Operations) notifies
everyone in Alpha's Sales, Marketing and Operations departments plus Alpha Designer (comparison
author), and no Beta users.

## Consistency: transactions and their limits

One decision writes three things that must agree: the **audit record**, the change's
**`reviewStatus`**, and (for approvals) the **notifications**.

**With transactions (MongoDB Atlas, any replica set):** the server checks once whether the
database supports transactions (the `hello` command, in `config/db.js`). On Atlas, all three
writes run inside **one transaction** (`mongoose.connection.transaction`). If any step fails,
**everything is rolled back**: no audit record, the change stays pending, and no notifications
are sent. Temporary write conflicts, such as two reviewers clicking at once, are retried
automatically. A test injects a failure in the notification step and checks that nothing was saved.

**Without transactions (a single local `mongod`):** the same steps run in the same order without
a transaction, so **this mode is not atomic**. It is designed to stay safe:

- The **audit record is written first** and is the source of truth. Its unique index means a
  second decision is impossible.
- The status update only applies if the change is **still pending**.
- Notification writes are **idempotent upserts**, so repeating them never duplicates.
- If the server fails after writing the audit record, the change can temporarily show *pending*
  while the audit and the approved feed already say *approved*. The **next attempt** on that
  change finds the audit record, **repairs** the status and missing notifications, and answers
  `409 already approved`. A separate test file runs on a single server and checks exactly this.

**In both modes**, a change is decided at most once: the unique index on `ChangeReview.changeId`
and the "only if still pending" update guarantee it, even under concurrent requests (also tested).

## Frontend

- **Reviews** (`/reviews`): pending changes grouped by project and versions, with the AI summary,
  evidence, departments, suggested action, impact basis, confidence and verification status.
  - Reviewers get **Approve** (optional comment) and **Reject** (comment required) on each change,
    with a confirmation step.
  - After a decision the change leaves the queue and a success message appears, including how many
    notifications were sent.
  - If someone else already decided it (`409`), the queue refreshes.
- **Approved** (`/approved`): the approved feed with project, values, departments, action,
  reviewer, time and comment.
- **Notifications** (`/notifications`): your notifications with **Mark as read**. The navbar shows
  an unread count.
- **Comparison results** on the project page now show each change's review status and any
  reviewer comment.
- Every page has loading, empty, error (with Retry) and success states.

## Limitations

- **No reopening or undo.** Decisions are final by design. Correcting one would need a new
  workflow (e.g. a new comparison, or a correction recorded as a new audit entry).
- **Fallback mode is not atomic.** See "Consistency" above. Atlas uses transactions.
- **Append-only is enforced in the application** (Mongoose hooks), not by database permissions.
  Someone with direct database access could still change records.
- **Notifications are in-app only** and fetched when pages change (no live push, email or external
  integrations).
- **The approved feed shows the latest 50** by default (`limit` up to 100); there is no paging beyond that.
- **No approval quorum yet:** `Organisation.approvalSettings` (required approvals, approver roles,
  self-approval) exists from Step 2 but is not enforced. One reviewer decision is final.
