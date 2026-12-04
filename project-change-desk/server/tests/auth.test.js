// Integration tests: real Express app + real Mongoose models + in-memory MongoDB.
// Run with:  npm test   (from server/ or the project root)
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startTestServer, seedTestData, TEST_PASSWORD } from './helpers/testServer.js';

let app, models, stop, data;

before(async () => {
  ({ app, models, stop } = await startTestServer());
  data = await seedTestData(models);
});
after(async () => stop?.());

async function loginAs(email, password = TEST_PASSWORD) {
  return request(app).post('/api/auth/login').send({ email, password });
}
async function tokenFor(email) {
  const res = await loginAs(email);
  assert.equal(res.status, 200, `login for ${email} failed: ${res.text}`);
  return res.body.token;
}
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

// Fails if anything that looks like a password or bcrypt hash is in the response.
function assertNoPasswordLeak(res) {
  const text = JSON.stringify(res.body);
  assert.doesNotMatch(text, /"password"/i, 'response contains a "password" field');
  assert.doesNotMatch(text, /\$2[aby]\$\d{2}\$/, 'response contains a bcrypt hash');
  assert.ok(!text.includes(TEST_PASSWORD), 'response contains the plain-text password');
}

describe('POST /api/auth/login', () => {
  it('logs in with correct credentials and returns a signed JWT', async () => {
    const res = await loginAs('designer@alpha.demo');

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.tokenType, 'Bearer');
    assert.equal(res.body.user.email, 'designer@alpha.demo');
    assert.equal(res.body.user.role, 'designer');
    assert.equal(res.body.user.organisation.slug, 'alpha');

    // Token carries user id (sub), organisation id and role, and expires.
    const payload = jwt.decode(res.body.token);
    assert.equal(payload.sub, String(data.users.alphaDesigner._id));
    assert.equal(payload.organisationId, String(data.orgs.alpha._id));
    assert.equal(payload.role, 'designer');
    assert.ok(payload.exp > payload.iat, 'token has an expiry');
    assert.equal(payload.password, undefined);
  });

  it('normalises the email (case and surrounding spaces)', async () => {
    const res = await loginAs('  Designer@ALPHA.demo ');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, 'designer@alpha.demo');
  });

  it('rejects an incorrect password with 401 and a generic message', async () => {
    const res = await loginAs('designer@alpha.demo', 'wrong-password');
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, 'Invalid email or password');
    assert.equal(res.body.token, undefined);
  });

  it('gives an unknown email exactly the same response as a wrong password', async () => {
    const unknown = await loginAs('nobody@alpha.demo', 'wrong-password');
    const wrongPw = await loginAs('designer@alpha.demo', 'wrong-password');
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.body, wrongPw.body);
  });

  it('returns 400 with details for invalid input', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'not-an-email' });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Validation failed');
    const fields = res.body.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ['email', 'password']);
  });
});

describe('Authentication middleware (GET /api/auth/me)', () => {
  it('returns 401 when no token is sent', async () => {
    const res = await request(app).get('/api/auth/me');
    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Authentication required');
    assert.equal(res.headers['www-authenticate'], 'Bearer');
  });

  it('returns 401 for a malformed token', async () => {
    const res = await request(app).get('/api/auth/me').set(bearer('not.a.jwt'));
    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Invalid authentication token');
  });

  it('returns 401 for a token signed with a different secret (forged)', async () => {
    const forged = jwt.sign(
      { organisationId: String(data.orgs.beta._id), role: 'reviewer' },
      'attacker-secret-attacker-secret-attacker-secret',
      { subject: String(data.users.alphaDesigner._id), expiresIn: '1h' },
    );
    const res = await request(app).get('/api/auth/me').set(bearer(forged));
    assert.equal(res.status, 401);
  });

  it('returns 401 for an expired token', async () => {
    const expired = jwt.sign(
      { organisationId: String(data.orgs.alpha._id), role: 'designer' },
      process.env.JWT_SECRET,
      { subject: String(data.users.alphaDesigner._id), expiresIn: -10 },
    );
    const res = await request(app).get('/api/auth/me').set(bearer(expired));
    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Session expired. Please log in again');
  });

  it('returns 401 for a non-Bearer Authorization header', async () => {
    const token = await tokenFor('designer@alpha.demo');
    const res = await request(app).get('/api/auth/me').set('Authorization', `Basic ${token}`);
    assert.equal(res.status, 401);
  });

  it('returns 401 when the user in a valid token no longer exists', async () => {
    const { User } = models;
    const temp = await User.create({
      name: 'Temp', email: 'temp@alpha.demo', role: 'designer',
      organisationId: data.orgs.alpha._id, password: TEST_PASSWORD,
    });
    const token = await tokenFor('temp@alpha.demo');
    await temp.deleteOne();

    const res = await request(app).get('/api/auth/me').set(bearer(token));
    assert.equal(res.status, 401);
  });

  it('returns the current user and organisation for a valid token', async () => {
    const token = await tokenFor('reviewer@beta.demo');
    const res = await request(app).get('/api/auth/me').set(bearer(token));

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, {
      id: String(data.users.betaReviewer._id),
      name: 'Beta Reviewer',
      email: 'reviewer@beta.demo',
      role: 'reviewer',
      department: null, // reviewers are unassigned by default
      organisation: { id: String(data.orgs.beta._id), name: 'Beta', slug: 'beta' },
    });
  });

  it('uses the role from the DATABASE, not the role written in the token', async () => {
    const { User } = models;
    const token = await tokenFor('marketing@alpha.demo'); // token says "marketing"
    await User.updateOne({ email: 'marketing@alpha.demo' }, { role: 'reviewer' });
    try {
      const res = await request(app).get('/api/auth/me').set(bearer(token));
      assert.equal(res.status, 200);
      assert.equal(res.body.user.role, 'reviewer');
    } finally {
      await User.updateOne({ email: 'marketing@alpha.demo' }, { role: 'marketing' });
    }
  });
});

describe('GET /api/projects — organisation isolation', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/projects');
    assert.equal(res.status, 401);
  });

  it('Alpha user sees only Alpha projects, never Beta ones', async () => {
    const token = await tokenFor('designer@alpha.demo');
    const res = await request(app).get('/api/projects').set(bearer(token));

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.projects.map((p) => p.name), ['Cedar Heights']);
    assert.ok(res.body.projects.every((p) => p.organisationId === String(data.orgs.alpha._id)));
  });

  it('Beta user sees only Beta projects, never Alpha ones', async () => {
    const token = await tokenFor('reviewer@beta.demo');
    const res = await request(app).get('/api/projects').set(bearer(token));

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.projects.map((p) => p.name), ['Birch Lane', 'Maple Court']);
    assert.ok(res.body.projects.every((p) => p.organisationId === String(data.orgs.beta._id)));
  });

  it('ignores an organisationId supplied in the query string, body or headers', async () => {
    const token = await tokenFor('designer@alpha.demo');
    const betaId = String(data.orgs.beta._id);
    const res = await request(app)
      .get(`/api/projects?organisationId=${betaId}`)
      .set(bearer(token))
      .set('X-Organisation-Id', betaId)
      .send({ organisationId: betaId });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.projects.map((p) => p.name), ['Cedar Heights']);
  });

  it('a token with a tampered organisationId is rejected (signature check)', async () => {
    const token = await tokenFor('designer@alpha.demo');
    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    claims.organisationId = String(data.orgs.beta._id);
    const tampered = [header, Buffer.from(JSON.stringify(claims)).toString('base64url'), signature].join('.');

    const res = await request(app).get('/api/projects').set(bearer(tampered));
    assert.equal(res.status, 401);
  });
});

describe('Password hashes never appear in API responses', () => {
  it('login, /me and /projects responses contain no password data', async () => {
    const login = await loginAs('reviewer@alpha.demo');
    assertNoPasswordLeak(login);

    const me = await request(app).get('/api/auth/me').set(bearer(login.body.token));
    assertNoPasswordLeak(me);

    const projects = await request(app).get('/api/projects').set(bearer(login.body.token));
    assertNoPasswordLeak(projects);

    assertNoPasswordLeak(await loginAs('reviewer@alpha.demo', 'wrong-password'));
  });

  it('passwords are stored as bcrypt hashes in the database', async () => {
    const user = await models.User.findOne({ email: 'designer@alpha.demo' }).select('+password').lean();
    assert.match(user.password, /^\$2[aby]\$10\$/);
    assert.notEqual(user.password, TEST_PASSWORD);
  });
});
