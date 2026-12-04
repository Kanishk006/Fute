// Approval workflow tests against an in-memory REPLICA SET, so the real
// transaction code path runs (as it does on MongoDB Atlas).
// Mock comparisons only: no OpenAI calls.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { startTestServer, seedTestData, TEST_PASSWORD } from './helpers/testServer.js';
import { createReviewableComparison, mockChange } from './helpers/reviewFixtures.js';

let app, models, stop, data;
const tokens = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

before(async () => {
  ({ app, models, stop } = await startTestServer({ replicaSet: true }));
  data = await seedTestData(models);
  // Test-only extra Beta user, to prove notifications never cross organisations.
  data.users.betaMarketing = await models.User.create({
    name: 'Beta Marketing', email: 'marketing@beta.test', role: 'marketing',
    organisationId: data.orgs.beta._id, password: TEST_PASSWORD,
  });
  for (const [key, email] of Object.entries({
    alphaDesigner: 'designer@alpha.demo',
    alphaReviewer: 'reviewer@alpha.demo',
    alphaMarketing: 'marketing@alpha.demo',
    betaReviewer: 'reviewer@beta.demo',
    betaDesigner: 'designer@beta.test',
    betaMarketing: 'marketing@beta.test',
  })) {
    const res = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    assert.equal(res.status, 200);
    tokens[key] = res.body.token;
  }
});
after(async () => stop?.());

const alphaComparison = (changes) =>
  createReviewableComparison(models, { org: data.orgs.alpha, designer: data.users.alphaDesigner, changes });
const betaComparison = (changes) =>
  createReviewableComparison(models, { org: data.orgs.beta, designer: data.users.betaDesigner, changes });

const approve = (changeId, who = 'alphaReviewer', body = {}) =>
  request(app).post(`/api/changes/${changeId}/approve`).set(auth(who)).send(body);
const reject = (changeId, who = 'alphaReviewer', body = { comment: 'Not agreed with the client' }) =>
  request(app).post(`/api/changes/${changeId}/reject`).set(auth(who)).send(body);
const feed = (who) => request(app).get('/api/changes/approved').set(auth(who));
const statusOf = async (comparisonId, changeId) =>
  (await models.Comparison.findById(comparisonId).lean()).changes.find((c) => String(c._id) === changeId);

describe('Environment', () => {
  it('the test database supports transactions (like Atlas)', async () => {
    const { supportsTransactions } = await import('../src/config/db.js');
    assert.equal(await supportsTransactions(), true);
  });
});

describe('Approving and rejecting', () => {
  it('reviewer approves a change: status, audit record and response', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Entrance facade', 'limestone', 'terracotta', ['Design', 'Marketing'])]);
    const res = await approve(changeIds[0], 'alphaReviewer', { comment: 'Matches the client brief' });

    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.review.decision, 'approved');
    assert.equal(res.body.review.previousStatus, 'pending');
    assert.equal(res.body.review.newStatus, 'approved');
    assert.equal(res.body.review.comment, 'Matches the client brief');
    assert.equal(res.body.review.reviewer.name, 'Alpha Reviewer');
    assert.equal(res.body.review.change.field, 'Entrance facade');

    const change = await statusOf(comparison._id, changeIds[0]);
    assert.equal(change.reviewStatus, 'approved');
    assert.equal(String(change.reviewedBy), String(data.users.alphaReviewer._id));
    assert.ok(change.reviewedAt instanceof Date);

    const audit = await models.ChangeReview.find({ changeId: changeIds[0] }).lean();
    assert.equal(audit.length, 1);
    assert.equal(String(audit[0].organisationId), String(data.orgs.alpha._id));
    assert.equal(String(audit[0].reviewerId), String(data.users.alphaReviewer._id));
  });

  it('approval comment is optional', async () => {
    const { changeIds } = await alphaComparison([mockChange('Budget', '5m', '6m', ['Finance'])]);
    const res = await approve(changeIds[0]);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.review.comment, null);
  });

  it('reviewer rejects a change with a comment', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Clubhouse area', '1,200 sqm', '1,350 sqm', ['Construction'])]);
    const res = await reject(changeIds[0], 'alphaReviewer', { comment: '  Exceeds approved budget  ' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.review.decision, 'rejected');
    assert.equal(res.body.review.comment, 'Exceeds approved budget'); // trimmed
    assert.equal(res.body.notificationsCreated, 0);
    assert.equal((await statusOf(comparison._id, changeIds[0])).reviewStatus, 'rejected');
  });

  it('rejection without a comment (missing, empty or only spaces) fails with 400', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Lobby', 'marble', 'granite')]);
    for (const body of [{}, { comment: '' }, { comment: '    ' }, { comment: null }]) {
      const res = await reject(changeIds[0], 'alphaReviewer', body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.match(res.body.details[0].message, /comment is required/);
    }
    assert.equal((await statusOf(comparison._id, changeIds[0])).reviewStatus, 'pending');
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 0);
  });

  it('each change in a comparison is decided individually', async () => {
    const { comparison, changeIds } = await alphaComparison([
      mockChange('Facade', 'stone', 'brick'),
      mockChange('Roof', 'flat', 'pitched'),
    ]);
    assert.equal((await approve(changeIds[0])).status, 200);
    const c = await models.Comparison.findById(comparison._id).lean();
    assert.deepEqual(c.changes.map((ch) => ch.reviewStatus), ['approved', 'pending']);
  });
});

describe('Permissions and tenant isolation', () => {
  let changeId, comparisonId;
  before(async () => {
    const r = await alphaComparison([mockChange('Parking', '100', '120')]);
    changeId = r.changeIds[0];
    comparisonId = r.comparison._id;
  });

  it('designer cannot approve or reject (403)', async () => {
    assert.equal((await approve(changeId, 'alphaDesigner')).status, 403);
    assert.equal((await reject(changeId, 'alphaDesigner')).status, 403);
  });

  it('marketing cannot approve or reject (403)', async () => {
    assert.equal((await approve(changeId, 'alphaMarketing')).status, 403);
    assert.equal((await reject(changeId, 'alphaMarketing')).status, 403);
  });

  it('unauthenticated requests are rejected (401)', async () => {
    assert.equal((await request(app).post(`/api/changes/${changeId}/approve`).send({})).status, 401);
    assert.equal((await request(app).get('/api/changes/approved')).status, 401);
  });

  it('Beta reviewer cannot approve or reject an Alpha change, even with its real id (404)', async () => {
    const a = await approve(changeId, 'betaReviewer');
    const r = await reject(changeId, 'betaReviewer');
    assert.equal(a.status, 404);
    assert.equal(a.body.message, 'Change not found');
    assert.equal(r.status, 404);
    assert.equal((await statusOf(comparisonId, changeId)).reviewStatus, 'pending');
    assert.equal(await models.ChangeReview.countDocuments({ changeId }), 0);
  });

  it('client-supplied organisationId / reviewerId / status are refused (400)', async () => {
    for (const body of [
      { organisationId: String(data.orgs.beta._id) },
      { reviewerId: String(data.users.betaReviewer._id) },
      { status: 'approved' },
    ]) {
      assert.equal((await approve(changeId, 'alphaReviewer', body)).status, 400);
    }
    assert.equal((await statusOf(comparisonId, changeId)).reviewStatus, 'pending');
  });

  it('Beta reviewer CAN decide Beta changes', async () => {
    const { changeIds } = await betaComparison([mockChange('Maple facade', 'wood', 'steel')]);
    assert.equal((await approve(changeIds[0], 'betaReviewer')).status, 200);
  });

  it('designers and marketing can view the review queue and change history', async () => {
    const queue = await request(app).get('/api/changes/pending').set(auth('alphaMarketing'));
    assert.equal(queue.status, 200);
    assert.ok(queue.body.changes.some((c) => c.changeId === changeId));
    const history = await request(app).get(`/api/changes/${changeId}/history`).set(auth('alphaDesigner'));
    assert.equal(history.status, 200);
    assert.equal(history.body.change.reviewStatus, 'pending');
  });

  it('Beta cannot see Alpha pending changes or history', async () => {
    const queue = await request(app).get('/api/changes/pending').set(auth('betaReviewer'));
    assert.equal(queue.status, 200);
    assert.ok(!queue.body.changes.some((c) => c.changeId === changeId));
    assert.equal((await request(app).get(`/api/changes/${changeId}/history`).set(auth('betaReviewer'))).status, 404);
  });
});

describe('Status transitions and duplicate decisions', () => {
  it('a change cannot be approved twice (409) and the first decision is kept', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Pool', '20m', '25m')]);
    assert.equal((await approve(changeIds[0], 'alphaReviewer', { comment: 'first' })).status, 200);
    const second = await approve(changeIds[0], 'alphaReviewer', { comment: 'second' });
    assert.equal(second.status, 409);
    assert.equal(second.body.details.reviewStatus, 'approved');

    const audit = await models.ChangeReview.find({ changeId: changeIds[0] }).lean();
    assert.equal(audit.length, 1);
    assert.equal(audit[0].comment, 'first');
    assert.equal((await statusOf(comparison._id, changeIds[0])).reviewComment, 'first');
  });

  it('an approved change cannot be rejected afterwards, and vice versa (409)', async () => {
    const { changeIds } = await alphaComparison([mockChange('Gym', 'small', 'large'), mockChange('Spa', 'no', 'yes')]);
    await approve(changeIds[0]);
    assert.equal((await reject(changeIds[0])).status, 409);
    await reject(changeIds[1]);
    assert.equal((await approve(changeIds[1])).status, 409);
  });

  it('simultaneous approve + reject: exactly one wins, one audit record', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Garden', 'lawn', 'meadow')]);
    const results = await Promise.all([approve(changeIds[0]), reject(changeIds[0])]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 1);
    const winner = results.find((r) => r.status === 200).body.review.decision;
    assert.equal((await statusOf(comparison._id, changeIds[0])).reviewStatus, winner);
  });

  it('changes of a comparison that is not completed cannot be decided (404)', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Not completed', '1', '2')]);
    await models.Comparison.updateOne({ _id: comparison._id }, { $set: { status: 'failed' } });
    assert.equal((await approve(changeIds[0])).status, 404);
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 0);
  });
});

describe('Audit history', () => {
  it('history records reviewer, organisation, decision, comment, timestamps and transition', async () => {
    const { changeIds } = await alphaComparison([mockChange('Lift count', '2', '3', ['Construction'])]);
    await reject(changeIds[0], 'alphaReviewer', { comment: 'Needs structural review first' });
    const res = await request(app).get(`/api/changes/${changeIds[0]}/history`).set(auth('alphaMarketing'));
    assert.equal(res.status, 200);
    assert.equal(res.body.history.length, 1);
    const [entry] = res.body.history;
    assert.equal(entry.changeId, changeIds[0]);
    assert.equal(entry.reviewer.name, 'Alpha Reviewer');
    assert.equal(entry.decision, 'rejected');
    assert.equal(entry.comment, 'Needs structural review first');
    assert.equal(entry.previousStatus, 'pending');
    assert.equal(entry.newStatus, 'rejected');
    assert.ok(Date.parse(entry.decidedAt));

    const stored = await models.ChangeReview.findOne({ changeId: changeIds[0] }).lean();
    assert.equal(String(stored.organisationId), String(data.orgs.alpha._id));
  });

  it('audit records cannot be modified or deleted through the application models', async () => {
    const { changeIds } = await alphaComparison([mockChange('Signage', 'blue', 'green')]);
    await approve(changeIds[0], 'alphaReviewer', { comment: 'ok' });
    const filter = { changeId: changeIds[0] };
    await assert.rejects(models.ChangeReview.updateOne(filter, { decision: 'rejected' }), /append-only/);
    await assert.rejects(models.ChangeReview.deleteOne(filter), /append-only/);
    const doc = await models.ChangeReview.findOne(filter);
    doc.comment = 'rewritten';
    await assert.rejects(doc.save(), /append-only/);
    assert.equal((await models.ChangeReview.findOne(filter).lean()).comment, 'ok');
  });
});

describe('Approved changes feed', () => {
  let approvedId, rejectedId, pendingId;
  before(async () => {
    const { changeIds } = await alphaComparison([
      mockChange('Feed approved', 'a', 'b'),
      mockChange('Feed rejected', 'c', 'd'),
      mockChange('Feed pending', 'e', 'f'),
    ]);
    [approvedId, rejectedId, pendingId] = changeIds;
    await approve(approvedId, 'alphaReviewer', { comment: 'fine' });
    await reject(rejectedId, 'alphaReviewer', { comment: 'no' });
  });

  it('approved changes appear, with project, change, reviewer and approval time', async () => {
    const res = await feed('alphaMarketing');
    assert.equal(res.status, 200);
    const item = res.body.changes.find((c) => c.changeId === approvedId);
    assert.ok(item, 'approved change missing from feed');
    assert.ok(item.project.name.startsWith('Review Project'));
    assert.equal(item.change.field, 'Feed approved');
    assert.equal(item.change.oldValue, 'a');
    assert.equal(item.change.newValue, 'b');
    assert.equal(item.reviewer.name, 'Alpha Reviewer');
    assert.ok(Date.parse(item.decidedAt));
  });

  it('rejected and pending changes never appear', async () => {
    const res = await feed('alphaDesigner');
    const ids = res.body.changes.map((c) => c.changeId);
    assert.ok(!ids.includes(rejectedId));
    assert.ok(!ids.includes(pendingId));
    assert.ok(res.body.changes.every((c) => c.decision === 'approved'));
  });

  it('feed is organisation-scoped: Beta never sees Alpha approvals (organisationId query ignored)', async () => {
    const res = await request(app)
      .get(`/api/changes/approved?organisationId=${data.orgs.alpha._id}`)
      .set(auth('betaReviewer'));
    assert.equal(res.status, 200);
    assert.ok(!res.body.changes.some((c) => c.changeId === approvedId));
    assert.ok(res.body.changes.every((c) => !c.project.name.startsWith('Review Project') || c.change.field === 'Maple facade'));
  });

  it('invalid limit is rejected (400)', async () => {
    assert.equal((await request(app).get('/api/changes/approved?limit=0').set(auth('alphaReviewer'))).status, 400);
    assert.equal((await request(app).get('/api/changes/approved?limit=abc').set(auth('alphaReviewer'))).status, 400);
  });
});

describe('Notifications', () => {
  const myNotifications = (who) => request(app).get('/api/notifications').set(auth(who));

  it('approval notifies affected-department users and the comparison author in the SAME organisation only', async () => {
    const { changeIds } = await alphaComparison([mockChange('Brochure date', '15 March', '22 March', ['Marketing', 'Sales'])]);
    const res = await approve(changeIds[0]);
    assert.equal(res.status, 200);
    // Alpha marketing (Marketing dept) + Alpha designer (comparison author)
    assert.equal(res.body.notificationsCreated, 2);

    const stored = await models.Notification.find({ changeId: changeIds[0] }).lean();
    const recipients = stored.map((n) => String(n.recipientId)).sort();
    assert.deepEqual(recipients, [String(data.users.alphaDesigner._id), String(data.users.alphaMarketing._id)].sort());
    assert.ok(stored.every((n) => String(n.organisationId) === String(data.orgs.alpha._id)));
    assert.deepEqual(stored.find((n) => String(n.recipientId) === String(data.users.alphaMarketing._id)).reason, 'affected-department');
    assert.deepEqual(stored[0].departments.sort(), ['Marketing', 'Sales']);

    const marketing = await myNotifications('alphaMarketing');
    assert.ok(marketing.body.notifications.some((n) => n.changeId === changeIds[0]));
    // Beta users (including Beta marketing) got nothing about the Alpha change.
    for (const who of ['betaMarketing', 'betaReviewer', 'betaDesigner']) {
      const beta = await myNotifications(who);
      assert.ok(!beta.body.notifications.some((n) => n.changeId === changeIds[0]), who);
    }
    // The reviewer is not notified about their own decision.
    assert.ok(!stored.some((n) => String(n.recipientId) === String(data.users.alphaReviewer._id)));
  });

  it('rejections create no notifications', async () => {
    const { changeIds } = await alphaComparison([mockChange('Rejected brochure', 'x', 'y', ['Marketing'])]);
    await reject(changeIds[0]);
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 0);
  });

  it('duplicate notifications are prevented (repeat attempts and the database index)', async () => {
    const { changeIds } = await alphaComparison([mockChange('Dup check', '1', '2', ['Marketing'])]);
    await approve(changeIds[0]);
    await approve(changeIds[0]); // 409; repair runs but must not add notifications
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 2);

    const existing = await models.Notification.findOne({ changeId: changeIds[0] }).lean();
    const { _id, ...copy } = existing;
    await assert.rejects(models.Notification.create(copy), (err) => err.code === 11000);
  });

  it('users can mark only their own notifications as read', async () => {
    const list = await myNotifications('alphaMarketing');
    const target = list.body.notifications[0];
    assert.equal(target.read, false);

    const other = await request(app).post(`/api/notifications/${target.id}/read`).set(auth('alphaDesigner'));
    assert.equal(other.status, 404);
    const cross = await request(app).post(`/api/notifications/${target.id}/read`).set(auth('betaMarketing'));
    assert.equal(cross.status, 404);

    const mine = await request(app).post(`/api/notifications/${target.id}/read`).set(auth('alphaMarketing'));
    assert.equal(mine.status, 200);
    assert.equal(mine.body.notification.read, true);
    const after = await myNotifications('alphaMarketing');
    assert.equal(after.body.unreadCount, list.body.unreadCount - 1);
  });
});

describe('Consistency (transactions)', () => {
  it('if a later step fails, NOTHING is saved: no audit, still pending, no notifications', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Atomic', 'old', 'new', ['Marketing'])]);
    const { Notification } = models;
    const original = Notification.bulkWrite;
    const originalError = console.error;
    Notification.bulkWrite = async () => {
      throw new Error('simulated failure while notifying');
    };
    console.error = () => {};
    try {
      const res = await approve(changeIds[0]);
      assert.equal(res.status, 500);
      assert.equal(res.body.message, 'simulated failure while notifying'); // dev mode; hidden in production
    } finally {
      Notification.bulkWrite = original;
      console.error = originalError;
    }
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 0);
    assert.equal((await statusOf(comparison._id, changeIds[0])).reviewStatus, 'pending');
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 0);

    // Nothing half-done blocks a clean retry.
    const retry = await approve(changeIds[0]);
    assert.equal(retry.status, 200);
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 2);
  });
});

describe('Invalid ids and malformed requests', () => {
  it('malformed or unknown change ids give 404 without errors', async () => {
    for (const id of ['not-an-id', '123', '64b000000000000000000000', String(new mongoose.Types.ObjectId())]) {
      assert.equal((await approve(id)).status, 404, id);
      assert.equal((await reject(id)).status, 404, id);
      assert.equal((await request(app).get(`/api/changes/${id}/history`).set(auth('alphaReviewer'))).status, 404);
    }
  });

  it('a comparison id is not accepted as a change id (404)', async () => {
    const { comparison } = await alphaComparison([mockChange('Wrong id', '1', '2')]);
    assert.equal((await approve(String(comparison._id))).status, 404);
  });

  it('bad comment types and lengths give 400', async () => {
    const { changeIds } = await alphaComparison([mockChange('Validation', '1', '2')]);
    assert.equal((await approve(changeIds[0], 'alphaReviewer', { comment: 42 })).status, 400);
    assert.equal((await approve(changeIds[0], 'alphaReviewer', { comment: 'x'.repeat(1001) })).status, 400);
    assert.equal((await reject(changeIds[0], 'alphaReviewer', { comment: 'bad\u0000char' })).status, 400);
    assert.equal((await approve(changeIds[0], 'alphaReviewer', { comment: 'x'.repeat(1000) })).status, 200);
  });

  it('malformed JSON gives 400, and errors never include stack traces', async () => {
    const res = await request(app)
      .post('/api/changes/64b000000000000000000000/approve')
      .set(auth('alphaReviewer'))
      .set('Content-Type', 'application/json')
      .send('{"comment": ');
    assert.equal(res.status, 400);
    assert.equal(res.body.stack, undefined);
  });
});
