// Departments: admin assignment, migration defaults and department-based
// approval notifications for ALL six departments. Mock comparisons only.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startTestServer, seedTestData, TEST_PASSWORD } from './helpers/testServer.js';
import { createReviewableComparison, mockChange } from './helpers/reviewFixtures.js';

const DEPARTMENTS = ['Design', 'Marketing', 'Sales', 'Construction', 'Finance', 'Operations'];

let app, models, stop, data;
const tokens = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });
const deptUsers = { alpha: {}, beta: {} }; // one read-only member per department, per organisation

before(async () => {
  ({ app, models, stop } = await startTestServer());
  data = await seedTestData(models);

  for (const dept of DEPARTMENTS) {
    for (const [orgKey, org] of [['alpha', data.orgs.alpha], ['beta', data.orgs.beta]]) {
      deptUsers[orgKey][dept] = await models.User.create({
        name: `${orgKey} ${dept}`, email: `${dept.toLowerCase()}@${orgKey}.dept.test`,
        role: 'marketing', department: dept, organisationId: org._id, password: TEST_PASSWORD,
      });
    }
  }
  for (const [key, email] of Object.entries({
    alphaDesigner: 'designer@alpha.demo', alphaReviewer: 'reviewer@alpha.demo',
    alphaMarketing: 'marketing@alpha.demo', alphaAdmin: 'admin@alpha.demo',
    betaAdmin: 'admin@beta.demo', betaReviewer: 'reviewer@beta.demo',
  })) {
    const res = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    assert.equal(res.status, 200, email);
    tokens[key] = res.body.token;
  }
});
after(async () => stop?.());

const alphaComparison = (changes) =>
  createReviewableComparison(models, { org: data.orgs.alpha, designer: data.users.alphaDesigner, changes });
const approve = (id, who = 'alphaReviewer') => request(app).post(`/api/changes/${id}/approve`).set(auth(who)).send({});
const recipientsOf = async (changeId) =>
  (await models.Notification.find({ changeId }).lean()).map((n) => String(n.recipientId)).sort();
const ids = (...users) => users.map((u) => String(u._id)).sort();

describe('User department field', () => {
  it('login and /me include the department', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'designer@alpha.demo', password: TEST_PASSWORD });
    assert.equal(login.body.user.department, 'Design');
    const me = await request(app).get('/api/auth/me').set(auth('alphaReviewer'));
    assert.equal(me.body.user.department, null);
  });

  it('the model rejects unknown departments', async () => {
    await assert.rejects(
      models.User.create({ name: 'X', email: 'x@alpha.dept.test', role: 'marketing', department: 'Legal', organisationId: data.orgs.alpha._id, password: TEST_PASSWORD }),
      /Department must be one of/,
    );
  });

  it('migration gives defaults ONLY to users without the field (designer->Design, marketing->Marketing, others unassigned)', async () => {
    const { applyDefaultDepartments } = await import('../src/services/user.service.js');
    const raw = models.User.collection; // bypass Mongoose defaults to simulate pre-migration accounts
    // A separate organisation, so these users don't take part in later notification tests.
    const gamma = await models.Organisation.create({ name: 'Gamma', slug: 'gamma' });
    const old = await Promise.all(
      [['old-designer', 'designer'], ['old-marketing', 'marketing'], ['old-reviewer', 'reviewer']].map(async ([n, role]) => {
        const u = await models.User.create({ name: n, email: `${n}@alpha.migrate.test`, role, organisationId: gamma._id, password: TEST_PASSWORD });
        await raw.updateOne({ _id: u._id }, { $unset: { department: '' } });
        return u;
      }),
    );

    const dryRun = await applyDefaultDepartments({ apply: false });
    assert.deepEqual(
      dryRun.map((p) => [p.email, p.department]).sort(),
      [['old-designer@alpha.migrate.test', 'Design'], ['old-marketing@alpha.migrate.test', 'Marketing'], ['old-reviewer@alpha.migrate.test', null]],
    );
    assert.equal(await raw.countDocuments({ _id: { $in: old.map((u) => u._id) }, department: { $exists: true } }), 0, 'dry run wrote');

    await applyDefaultDepartments({ apply: true });
    const after = await raw.find({ _id: { $in: old.map((u) => u._id) } }).toArray();
    assert.deepEqual(after.map((u) => u.department).sort(), ['Design', 'Marketing', null].sort());
    // Existing assignments are never overwritten, and a second run does nothing.
    assert.equal((await models.User.findById(data.users.alphaMarketing._id).lean()).department, 'Marketing');
    assert.deepEqual(await applyDefaultDepartments({ apply: true }), []);
  });
});

describe('Department administration (admin only, own organisation only)', () => {
  it('admin lists the users of their own organisation only, without password data', async () => {
    const res = await request(app).get('/api/users').set(auth('alphaAdmin'));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.departments, DEPARTMENTS);
    const emails = res.body.users.map((u) => u.email);
    assert.ok(emails.includes('reviewer@alpha.demo'));
    assert.ok(!emails.some((e) => e.includes('beta')));
    assert.doesNotMatch(res.text, /password|\$2[aby]\$/);
  });

  it('admin assigns and unassigns a department', async () => {
    const id = data.users.alphaReviewer._id;
    const set = await request(app).patch(`/api/users/${id}/department`).set(auth('alphaAdmin')).send({ department: 'Finance' });
    assert.equal(set.status, 200, set.text);
    assert.equal(set.body.user.department, 'Finance');
    assert.equal((await models.User.findById(id).lean()).department, 'Finance');

    const unset = await request(app).patch(`/api/users/${id}/department`).set(auth('alphaAdmin')).send({ department: null });
    assert.equal(unset.status, 200);
    assert.equal(unset.body.user.department, null);
  });

  it('invalid departments, extra fields and malformed bodies are rejected (400)', async () => {
    const url = `/api/users/${data.users.alphaReviewer._id}/department`;
    for (const body of [{ department: 'Legal' }, { department: 'design' }, {}, { department: 'Finance', role: 'admin' }, { department: 'Finance', organisationId: String(data.orgs.beta._id) }]) {
      assert.equal((await request(app).patch(url).set(auth('alphaAdmin')).send(body)).status, 400, JSON.stringify(body));
    }
    const user = await models.User.findById(data.users.alphaReviewer._id).lean();
    assert.equal(user.role, 'reviewer');
    assert.equal(String(user.organisationId), String(data.orgs.alpha._id));
  });

  it('admin cannot change users of another organisation (404), or invalid ids (404)', async () => {
    const beta = await request(app).patch(`/api/users/${data.users.betaReviewer._id}/department`).set(auth('alphaAdmin')).send({ department: 'Sales' });
    assert.equal(beta.status, 404);
    assert.equal((await models.User.findById(data.users.betaReviewer._id).lean()).department, null);
    assert.equal((await request(app).patch('/api/users/nope/department').set(auth('alphaAdmin')).send({ department: 'Sales' })).status, 404);
  });

  it('non-admins cannot list users or change departments, including their own (403)', async () => {
    for (const who of ['alphaDesigner', 'alphaReviewer', 'alphaMarketing']) {
      assert.equal((await request(app).get('/api/users').set(auth(who))).status, 403, who);
      const self = who === 'alphaDesigner' ? data.users.alphaDesigner : who === 'alphaReviewer' ? data.users.alphaReviewer : data.users.alphaMarketing;
      assert.equal((await request(app).patch(`/api/users/${self._id}/department`).set(auth(who)).send({ department: 'Finance' })).status, 403, who);
    }
    assert.equal((await request(app).get('/api/users')).status, 401);
  });

  it('there is no endpoint to change your own role/department via your profile', async () => {
    assert.equal((await request(app).patch('/api/auth/me').set(auth('alphaMarketing')).send({ department: 'Finance', role: 'admin' })).status, 404);
    assert.equal((await models.User.findById(data.users.alphaMarketing._id).lean()).role, 'marketing');
  });

  it('admins cannot upload, compare or approve (403)', async () => {
    const { changeIds } = await alphaComparison([mockChange('Admin check', '1', '2')]);
    assert.equal((await approve(changeIds[0], 'alphaAdmin')).status, 403);
    assert.equal((await request(app).post(`/api/projects/${data.projects.cedar._id}/compare`).set(auth('alphaAdmin')).send({ oldVersion: 1, newVersion: 2 })).status, 403);
    assert.equal(
      (await request(app).post(`/api/projects/${data.projects.cedar._id}/documents`).set(auth('alphaAdmin')).attach('file', Buffer.from('x y z'), 'a.txt')).status,
      403,
    );
  });
});

describe('Approval notifications by department', () => {
  for (const dept of DEPARTMENTS) {
    it(`${dept}: notifies ${dept} users of the same organisation + the comparison author only`, async () => {
      const { changeIds } = await alphaComparison([mockChange(`${dept} change`, 'old', 'new', [dept])]);
      const res = await approve(changeIds[0]);
      assert.equal(res.status, 200, res.text);

      // The designer is the comparison author (and, for Design, also a member: still one notification).
      const expected = [deptUsers.alpha[dept], data.users.alphaDesigner];
      if (dept === 'Marketing') expected.push(data.users.alphaMarketing); // the seeded marketing user
      assert.deepEqual(await recipientsOf(changeIds[0]), ids(...expected));
      // Never the Beta user of the same department.
      assert.ok(!(await recipientsOf(changeIds[0])).includes(String(deptUsers.beta[dept]._id)));
      // The department member's notification says why.
      const n = await models.Notification.findOne({ changeId: changeIds[0], recipientId: deptUsers.alpha[dept]._id }).lean();
      assert.equal(n.reason, 'affected-department');
      assert.deepEqual(n.departments, [dept]);
    });
  }

  it('a change affecting several departments gives each user ONE notification', async () => {
    const { changeIds } = await alphaComparison([mockChange('Multi', '1', '2', ['Design', 'Sales', 'Finance'])]);
    await approve(changeIds[0]);
    const recipients = await recipientsOf(changeIds[0]);
    // The designer is both the author AND in Design: still exactly once.
    assert.deepEqual(recipients, ids(deptUsers.alpha.Design, deptUsers.alpha.Sales, deptUsers.alpha.Finance, data.users.alphaDesigner));
    assert.equal(new Set(recipients).size, recipients.length);
  });

  it('unassigned users and other departments are not notified', async () => {
    const { changeIds } = await alphaComparison([mockChange('Only finance', '1', '2', ['Finance'])]);
    await approve(changeIds[0]);
    const recipients = await recipientsOf(changeIds[0]);
    assert.ok(!recipients.includes(String(data.users.alphaAdmin._id))); // unassigned
    assert.ok(!recipients.includes(String(deptUsers.alpha.Sales._id)));
    assert.ok(!recipients.includes(String(data.users.alphaMarketing._id)));
  });

  it('the approving reviewer is never notified, even when in an affected department', async () => {
    await models.User.updateOne({ _id: data.users.alphaReviewer._id }, { $set: { department: 'Operations' } });
    const second = await models.User.create({
      name: 'Second Reviewer', email: 'reviewer2@alpha.dept.test', role: 'reviewer',
      department: 'Operations', organisationId: data.orgs.alpha._id, password: TEST_PASSWORD,
    });
    try {
      const { changeIds } = await alphaComparison([mockChange('Ops change', '1', '2', ['Operations'])]);
      await approve(changeIds[0], 'alphaReviewer');
      const recipients = await recipientsOf(changeIds[0]);
      assert.ok(!recipients.includes(String(data.users.alphaReviewer._id)));
      assert.ok(recipients.includes(String(second._id))); // a DIFFERENT reviewer in Operations is notified
    } finally {
      await models.User.updateOne({ _id: data.users.alphaReviewer._id }, { $set: { department: null } });
    }
  });

  it('a department assigned by an admin takes effect for the next approval', async () => {
    const target = data.users.alphaMarketing;
    await request(app).patch(`/api/users/${target._id}/department`).set(auth('alphaAdmin')).send({ department: 'Construction' });
    try {
      const { changeIds } = await alphaComparison([mockChange('Structure', '1', '2', ['Construction'])]);
      await approve(changeIds[0]);
      assert.ok((await recipientsOf(changeIds[0])).includes(String(target._id)));
    } finally {
      await request(app).patch(`/api/users/${target._id}/department`).set(auth('alphaAdmin')).send({ department: 'Marketing' });
    }
  });

  it('rejected changes trigger no notifications for any department', async () => {
    const { changeIds } = await alphaComparison([mockChange('Rejected all', '1', '2', DEPARTMENTS)]);
    const res = await request(app).post(`/api/changes/${changeIds[0]}/reject`).set(auth('alphaReviewer')).send({ comment: 'No' });
    assert.equal(res.status, 200);
    assert.equal(await models.Notification.countDocuments({ changeId: changeIds[0] }), 0);
  });

  it('Beta approvals never notify Alpha users of the same departments', async () => {
    const { changeIds } = await createReviewableComparison(models, {
      org: data.orgs.beta, designer: data.users.betaDesigner, changes: [mockChange('Beta all', '1', '2', DEPARTMENTS)],
    });
    assert.equal((await approve(changeIds[0], 'betaReviewer')).status, 200);
    const notified = await models.Notification.find({ changeId: changeIds[0] }).populate('recipientId', 'organisationId').lean();
    assert.equal(notified.length, DEPARTMENTS.length + 1); // six Beta department users + Beta designer
    assert.ok(notified.every((n) => String(n.recipientId.organisationId) === String(data.orgs.beta._id)));
    assert.ok(notified.every((n) => String(n.organisationId) === String(data.orgs.beta._id)));
  });
});

describe('Mark all notifications as read', () => {
  it('marks only YOUR unread notifications', async () => {
    const before = await request(app).get('/api/notifications').set(auth('alphaDesigner'));
    assert.ok(before.body.unreadCount > 0);
    const otherUnreadBefore = await models.Notification.countDocuments({ recipientId: deptUsers.alpha.Finance._id, readAt: null });

    const res = await request(app).post('/api/notifications/read-all').set(auth('alphaDesigner'));
    assert.equal(res.status, 200);
    assert.equal(res.body.updated, before.body.unreadCount);
    assert.equal((await request(app).get('/api/notifications').set(auth('alphaDesigner'))).body.unreadCount, 0);
    assert.equal(await models.Notification.countDocuments({ recipientId: deptUsers.alpha.Finance._id, readAt: null }), otherUnreadBefore);
  });
});
