// Approval workflow on a SINGLE MongoDB server WITHOUT transactions (the
// fallback mode). Checks that decisions are still unique, scoped and
// idempotent, and that a half-finished decision is repaired on the next attempt.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startTestServer, seedTestData, TEST_PASSWORD } from './helpers/testServer.js';
import { createReviewableComparison, mockChange } from './helpers/reviewFixtures.js';

let app, models, stop, data;
const tokens = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

before(async () => {
  ({ app, models, stop } = await startTestServer()); // standalone: no transactions
  data = await seedTestData(models);
  for (const [key, email] of Object.entries({
    alphaReviewer: 'reviewer@alpha.demo',
    alphaMarketing: 'marketing@alpha.demo',
    betaReviewer: 'reviewer@beta.demo',
  })) {
    tokens[key] = (await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD })).body.token;
  }
});
after(async () => stop?.());

const alphaComparison = (changes) =>
  createReviewableComparison(models, { org: data.orgs.alpha, designer: data.users.alphaDesigner, changes });
const approve = (id, who = 'alphaReviewer') => request(app).post(`/api/changes/${id}/approve`).set(auth(who)).send({});
const statusOf = async (comparisonId, changeId) =>
  (await models.Comparison.findById(comparisonId).lean()).changes.find((c) => String(c._id) === changeId).reviewStatus;

describe('Without transactions (fallback mode)', () => {
  it('the test database does NOT support transactions', async () => {
    const { supportsTransactions } = await import('../src/config/db.js');
    assert.equal(await supportsTransactions(), false);
  });

  it('approval, audit, feed and notifications work', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Facade', 'stone', 'brick', ['Marketing'])]);
    const res = await approve(changeIds[0]);
    assert.equal(res.status, 200, res.text);
    assert.equal(await statusOf(comparison._id, changeIds[0]), 'approved');
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 1);
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 2);
    const feed = await request(app).get('/api/changes/approved').set(auth('alphaMarketing'));
    assert.ok(feed.body.changes.some((c) => c.changeId === changeIds[0]));
  });

  it('duplicate and cross-tenant decisions are still refused', async () => {
    const { changeIds } = await alphaComparison([mockChange('Roof', 'flat', 'pitched')]);
    assert.equal((await approve(changeIds[0], 'betaReviewer')).status, 404);
    assert.equal((await approve(changeIds[0])).status, 200);
    assert.equal((await approve(changeIds[0])).status, 409);
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 1);
  });

  it('a half-finished decision (audit saved, later step failed) is repaired by the next attempt', async () => {
    const { comparison, changeIds } = await alphaComparison([mockChange('Pool', '20m', '25m', ['Marketing'])]);
    const { Comparison } = models;
    const originalUpdateOne = Comparison.updateOne;
    const originalError = console.error;
    console.error = () => {};
    Comparison.updateOne = function failOnce() {
      Comparison.updateOne = originalUpdateOne; // only the first call fails
      throw new Error('simulated crash after the audit record was written');
    };
    let first;
    try {
      first = await approve(changeIds[0]);
    } finally {
      Comparison.updateOne = originalUpdateOne;
      console.error = originalError;
    }
    assert.equal(first.status, 500);

    // Without a transaction the audit record stays (it is the source of truth)...
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 1);
    assert.equal(await statusOf(comparison._id, changeIds[0]), 'pending');
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 0);

    // ...and the next attempt reports "already approved" AND repairs the rest.
    const second = await approve(changeIds[0]);
    assert.equal(second.status, 409);
    assert.equal(second.body.details.reviewStatus, 'approved');
    assert.equal(await statusOf(comparison._id, changeIds[0]), 'approved');
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 2);

    // Repeating again changes nothing (idempotent).
    assert.equal((await approve(changeIds[0])).status, 409);
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 2);
    assert.equal(await models.ChangeReview.countDocuments({ changeId: changeIds[0] }), 1);
  });
});
