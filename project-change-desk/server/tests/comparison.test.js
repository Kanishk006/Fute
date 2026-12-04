// Integration tests for AI comparison. OpenAI is replaced by a fake client:
// no network calls, no API credits.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import OpenAI from 'openai';
import { startTestServer, seedTestData, TEST_PASSWORD } from './helpers/testServer.js';
import { createFakeOpenAI, aiResponse, validAnalysis } from './helpers/fakeOpenAI.js';

const fixture = (name) => readFileSync(new URL(`../fixtures/assessment/${name}`, import.meta.url));
const CEDAR_V1 = fixture('cedar-heights-v1.txt');
const CEDAR_V2 = fixture('cedar-heights-v2.txt');

let app, models, stop, data, fake, setOpenAIClient;
const tokens = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

before(async () => {
  ({ app, models, stop } = await startTestServer());
  ({ setOpenAIClient } = await import('../src/services/openai.service.js'));
  data = await seedTestData(models);

  for (const [key, email] of Object.entries({
    alphaDesigner: 'designer@alpha.demo',
    alphaReviewer: 'reviewer@alpha.demo',
    alphaMarketing: 'marketing@alpha.demo',
    betaDesigner: 'designer@beta.test',
  })) {
    const res = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    tokens[key] = res.body.token;
  }

  // The exact assessment fixtures become Cedar Heights v1 and v2 (through the real upload API).
  for (const [buffer, name] of [[CEDAR_V1, 'cedar-heights-v1.txt'], [CEDAR_V2, 'cedar-heights-v2.txt']]) {
    const res = await request(app)
      .post(`/api/projects/${data.projects.cedar._id}/documents`)
      .set(auth('alphaDesigner'))
      .attach('file', buffer, name);
    assert.equal(res.status, 201, res.text);
  }
});
after(async () => stop?.());

beforeEach(() => {
  fake = createFakeOpenAI();
  fake.respond = (params) => aiResponse(validAnalysis(params));
  setOpenAIClient(fake);
});

const compare = (projectId, body, who = 'alphaDesigner') =>
  request(app).post(`/api/projects/${projectId}/compare`).set(auth(who)).send(body);

async function uploadTo(projectId, text, name = 'doc.txt') {
  const res = await request(app)
    .post(`/api/projects/${projectId}/documents`)
    .set(auth('alphaDesigner'))
    .attach('file', Buffer.from(text), name);
  assert.equal(res.status, 201, res.text);
  return res.body.document;
}
async function newAlphaProject(name, ...texts) {
  const project = await models.Project.create({ name, organisationId: data.orgs.alpha._id });
  for (const t of texts) await uploadTo(project._id, t);
  return project;
}

describe('Successful comparison (Cedar Heights v1 -> v2)', () => {
  let res;
  let request0; // what was sent to the (fake) OpenAI API

  it('returns exactly the three expected factual changes, with evidence from both versions', async () => {
    res = await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 201, res.text);

    const c = res.body.comparison;
    assert.equal(c.status, 'completed');
    assert.equal(res.body.reused, false);
    assert.equal(c.oldVersion, 1);
    assert.equal(c.newVersion, 2);
    assert.ok(c.summary.length > 0);

    const byField = Object.fromEntries(c.changes.map((ch) => [ch.field, ch]));
    assert.deepEqual(Object.keys(byField).sort(), ['Clubhouse area', 'Entrance facade', 'Sales gallery opening']);

    assert.equal(byField['Entrance facade'].oldValue, 'limestone');
    assert.equal(byField['Entrance facade'].newValue, 'terracotta');
    assert.equal(byField['Entrance facade'].oldEvidence, 'Entrance facade: limestone');
    assert.equal(byField['Entrance facade'].newEvidence, 'Entrance facade: terracotta');
    assert.equal(byField['Clubhouse area'].oldValue, '1,200 sqm');
    assert.equal(byField['Clubhouse area'].newValue, '1,350 sqm');
    assert.equal(byField['Sales gallery opening'].oldValue, '15 March 2027');
    assert.equal(byField['Sales gallery opening'].newValue, '22 March 2027');

    for (const ch of c.changes) {
      assert.equal(ch.source, 'deterministic');
      assert.equal(ch.verification.status, 'verified');
      assert.equal(ch.impactBasis, 'inferred');
      assert.equal(ch.reviewStatus, 'pending'); // nothing is approved automatically
      assert.ok(ch.affectedDepartments.length > 0);
      assert.ok(ch.suggestedAction);
    }

    // Apartment mix is unchanged and must NOT be reported as a change.
    assert.ok(c.unchangedFields.includes('Apartment mix'));
    assert.ok(!c.changes.some((ch) => ch.field === 'Apartment mix'));
    assert.equal(c.aiModel, 'gpt-test-model-2026');
    assert.equal(c.usage.totalTokens, 1500);
    assert.equal(c.organisationId, undefined);
    assert.equal(fake.calls.length, 1);
    request0 = fake.calls[0];
  });

  it('sent the documents from MongoDB to the configured model with a strict JSON schema', async () => {
    assert.equal(request0.model, 'gpt-test-model');
    assert.equal(request0.text.format.type, 'json_schema');
    assert.equal(request0.text.format.strict, true);
    assert.equal(request0.store, false);
    const input = JSON.parse(request0.input);
    assert.equal(input.oldDocument.text, CEDAR_V1.toString('utf8'));
    assert.equal(input.newDocument.text, CEDAR_V2.toString('utf8'));
    assert.deepEqual(input.detectedChanges.map((d) => d.field), ['Entrance facade', 'Clubhouse area', 'Sales gallery opening']);
    assert.ok(input.unchangedFields.includes('Apartment mix'));
    assert.ok(!JSON.stringify(request0).includes(String(data.orgs.alpha._id)), 'no tenant ids sent to OpenAI');

    const stored = await models.Comparison.findById(res.body.comparison.id).lean();
    assert.equal(String(stored.organisationId), String(data.orgs.alpha._id));
    assert.equal(stored.status, 'completed');
    assert.equal(stored.changes.length, 3);
  });
});

describe('Request validation and access control', () => {
  it('rejects identical versions (400) without calling the AI', async () => {
    const res = await compare(data.projects.cedar._id, { oldVersion: 2, newVersion: 2 });
    assert.equal(res.status, 400);
    assert.match(res.body.details[0].message, /two different versions/);
    assert.equal(fake.calls.length, 0);
  });

  it('rejects oldVersion greater than newVersion (400)', async () => {
    const res = await compare(data.projects.cedar._id, { oldVersion: 2, newVersion: 1 });
    assert.equal(res.status, 400);
    assert.match(res.body.details[0].message, /lower than newVersion/);
  });

  it('rejects non-integer or missing versions (400)', async () => {
    assert.equal((await compare(data.projects.cedar._id, { oldVersion: '1', newVersion: 2 })).status, 400);
    assert.equal((await compare(data.projects.cedar._id, { oldVersion: 1.5, newVersion: 2 })).status, 400);
    assert.equal((await compare(data.projects.cedar._id, { newVersion: 2 })).status, 400);
  });

  it('rejects document content supplied by the client (400)', async () => {
    const res = await compare(data.projects.cedar._id, {
      oldVersion: 1,
      newVersion: 2,
      oldContent: 'Entrance facade: gold',
      newContent: 'Entrance facade: platinum',
    });
    assert.equal(res.status, 400);
    assert.equal(fake.calls.length, 0);
  });

  it('missing document version -> 404 without calling the AI', async () => {
    const res = await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 9 });
    assert.equal(res.status, 404);
    assert.match(res.body.message, /Version 9 not found/);
    assert.equal(fake.calls.length, 0);
  });

  it('versions from a different project cannot be combined (404)', async () => {
    // "Lone Project" has only version 1; version 2 exists only in Cedar Heights.
    const lone = await newAlphaProject('Lone Project', 'Entrance facade: brick.');
    const res = await compare(lone._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 404);
    assert.match(res.body.message, /Version 2 not found/);
    assert.equal(fake.calls.length, 0);
  });

  it('Beta designer cannot compare Alpha documents (404)', async () => {
    const res = await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 2 }, 'betaDesigner');
    assert.equal(res.status, 404);
    assert.equal(res.body.message, 'Project not found');
    assert.equal(fake.calls.length, 0);
  });

  it('Beta cannot read Alpha comparisons (404)', async () => {
    const list = await request(app).get(`/api/projects/${data.projects.cedar._id}/comparisons`).set(auth('betaDesigner'));
    assert.equal(list.status, 404);
    const existing = await models.Comparison.findOne({ projectId: data.projects.cedar._id }).lean();
    const viaBeta = await request(app)
      .get(`/api/projects/${data.projects.maple._id}/comparisons/${existing._id}`)
      .set(auth('betaDesigner'));
    assert.equal(viaBeta.status, 404);
  });

  it('only designers can start a comparison (reviewer/marketing 403, anonymous 401)', async () => {
    assert.equal((await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 2 }, 'alphaReviewer')).status, 403);
    assert.equal((await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 2 }, 'alphaMarketing')).status, 403);
    const anon = await request(app).post(`/api/projects/${data.projects.cedar._id}/compare`).send({ oldVersion: 1, newVersion: 2 });
    assert.equal(anon.status, 401);
    assert.equal(fake.calls.length, 0);
  });

  it('any role in the organisation can read comparisons', async () => {
    const list = await request(app).get(`/api/projects/${data.projects.cedar._id}/comparisons`).set(auth('alphaReviewer'));
    assert.equal(list.status, 200);
    assert.ok(list.body.count >= 1);
    const one = await request(app)
      .get(`/api/projects/${data.projects.cedar._id}/comparisons/${list.body.comparisons[0].id}`)
      .set(auth('alphaMarketing'));
    assert.equal(one.status, 200);
    assert.ok(Array.isArray(one.body.comparison.changes));
  });
});

describe('Duplicate requests', () => {
  it('repeating a completed comparison returns the stored result without a new AI call', async () => {
    const res = await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 200);
    assert.equal(res.body.reused, true);
    assert.equal(res.body.comparison.changeCount, 3);
    assert.equal(fake.calls.length, 0);
    assert.equal(await models.Comparison.countDocuments({ projectId: data.projects.cedar._id }), 1);
  });

  it('two simultaneous identical requests make only ONE AI call', async () => {
    const project = await newAlphaProject('Simultaneous', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = async (params) => {
      await new Promise((r) => setTimeout(r, 150)); // slow AI
      return aiResponse(validAnalysis(params));
    };
    const [a, b] = await Promise.all([
      compare(project._id, { oldVersion: 1, newVersion: 2 }),
      compare(project._id, { oldVersion: 1, newVersion: 2 }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal(fake.calls.length, 1);
    assert.equal(await models.Comparison.countDocuments({ projectId: project._id }), 1);
  });
});

describe('AI failures, retries and hallucination checks', () => {
  it('invalid structured output -> 502, comparison failed, no change records saved', async () => {
    const project = await newAlphaProject('Invalid Output', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = (params) => {
      const body = validAnalysis(params);
      body.assessments[0].affectedDepartments = ['Legal']; // not an allowed department
      return aiResponse(body);
    };
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 502);
    assert.equal(res.body.details.code, 'AI_INVALID_OUTPUT');
    assert.equal(res.body.details.retryable, true);
    assert.equal(res.body.stack, undefined);

    const stored = await models.Comparison.findById(res.body.details.comparisonId).lean();
    assert.equal(stored.status, 'failed');
    assert.equal(stored.changes.length, 0);
    assert.equal(stored.error.code, 'AI_INVALID_OUTPUT');
  });

  it('non-JSON output and out-of-range confidence are rejected', async () => {
    const project = await newAlphaProject('Garbage Output', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = () => aiResponse('Sure! Here are the changes: ...');
    assert.equal((await compare(project._id, { oldVersion: 1, newVersion: 2 })).status, 502);

    fake.respond = (params) => {
      const body = validAnalysis(params);
      body.assessments[0].confidence = 7;
      return aiResponse(body);
    };
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 502);
    assert.match(res.body.message, /confidence/);
  });

  it('an answer cut off by the token limit is a failure, not a partial result', async () => {
    const project = await newAlphaProject('Cut Off', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = () => aiResponse('{"summary": "trunc', { status: 'incomplete' });
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 502);
    assert.equal(res.body.details.code, 'AI_INCOMPLETE');
  });

  it('OpenAI timeout -> 504 retryable; documents are preserved', async () => {
    const project = await newAlphaProject('Timeout', 'Budget: 5m.', 'Budget: 6m.');
    const docsBefore = await models.Document.find({ projectId: project._id }).lean();
    fake.respond = () => {
      throw new OpenAI.APIConnectionTimeoutError();
    };
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 504);
    assert.equal(res.body.details.code, 'AI_TIMEOUT');
    assert.equal(res.body.details.retryable, true);
    assert.deepEqual(await models.Document.find({ projectId: project._id }).lean(), docsBefore);
  });

  it('rate limit -> 429 retryable', async () => {
    const project = await newAlphaProject('Rate Limited', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = () => {
      throw OpenAI.APIError.generate(429, { error: { message: 'Rate limit reached' } }, undefined, new Headers());
    };
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 429);
    assert.equal(res.body.details.code, 'AI_RATE_LIMITED');
  });

  it('retry after failure reuses the same record and completes, without re-uploading', async () => {
    const project = await newAlphaProject('Retry', 'Budget: 5m. Parking: 100 spaces.', 'Budget: 6m. Parking: 100 spaces.');
    fake.respond = () => {
      throw new OpenAI.APIConnectionTimeoutError();
    };
    const first = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(first.status, 504);

    fake.respond = (params) => aiResponse(validAnalysis(params));
    const second = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(second.status, 201, second.text);
    assert.equal(second.body.comparison.id, first.body.details.comparisonId);
    assert.equal(second.body.comparison.status, 'completed');
    assert.equal(second.body.comparison.attempts, 2);
    assert.equal(second.body.comparison.error, null);
    assert.equal(second.body.comparison.changes[0].field, 'Budget');
    assert.equal(await models.Comparison.countDocuments({ projectId: project._id }), 1);
    assert.equal(await models.Document.countDocuments({ projectId: project._id }), 2);
  });

  it('a comparison that is still running gives 409', async () => {
    const project = await newAlphaProject('Running', 'Budget: 5m.', 'Budget: 6m.');
    const [d1, d2] = await models.Document.find({ projectId: project._id }).sort({ version: 1 }).lean();
    await models.Comparison.create({
      organisationId: data.orgs.alpha._id, projectId: project._id,
      oldDocumentId: d1._id, oldVersion: 1, newDocumentId: d2._id, newVersion: 2,
      status: 'pending', startedAt: new Date(), createdBy: data.users.alphaDesigner._id,
    });
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 409);
    assert.equal(fake.calls.length, 0);
  });

  it('unsupported AI evidence is kept but flagged as unverified (not silently trusted or dropped)', async () => {
    const project = await newAlphaProject('Evidence', 'Budget: 5m. Apartment mix: 2 BHK.', 'Budget: 6m. Apartment mix: 2 BHK.');
    fake.respond = (params) =>
      aiResponse(
        validAnalysis(params, {
          additionalChanges: [
            {
              // Invented: no "Parking" anywhere in either version.
              field: 'Parking', oldValue: '100 spaces', newValue: '200 spaces',
              oldEvidence: 'Parking: 100 spaces', newEvidence: 'Parking: 200 spaces',
              affectedDepartments: ['Construction'], suggestedAction: 'Revise parking plan',
              impactBasis: 'inferred', confidence: 0.95, uncertainty: null,
            },
            {
              // Contradicts the exact comparison: Apartment mix did not change.
              field: 'Apartment mix', oldValue: '2 BHK', newValue: '3 BHK',
              oldEvidence: 'Apartment mix: 2 BHK', newEvidence: 'Apartment mix: 3 BHK',
              affectedDepartments: ['Sales'], suggestedAction: 'Update sales sheets',
              impactBasis: 'inferred', confidence: 0.9, uncertainty: null,
            },
          ],
        }),
      );

    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 201, res.text);
    const c = res.body.comparison;
    const byField = Object.fromEntries(c.changes.map((ch) => [ch.field, ch]));

    assert.equal(byField.Budget.verification.status, 'verified');

    const parking = byField.Parking;
    assert.equal(parking.source, 'ai');
    assert.equal(parking.verification.status, 'unverified');
    assert.equal(parking.verification.oldEvidenceFound, false);
    assert.equal(parking.verification.newEvidenceFound, false);
    assert.match(parking.uncertainty, /not found in the old version/);
    assert.equal(parking.confidence, 0.95, 'high confidence does not make it verified');

    const mix = byField['Apartment mix'];
    assert.equal(mix.verification.status, 'unverified');
    assert.match(mix.uncertainty, /UNCHANGED/);

    assert.equal(c.unverifiedCount, 2);
    assert.ok(c.warnings.some((w) => w.includes('Parking')));
  });

  it('a missing AI assessment is flagged instead of invented', async () => {
    const project = await newAlphaProject('No Assessment', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = (params) => aiResponse({ ...validAnalysis(params), assessments: [] });
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 201);
    const [change] = res.body.comparison.changes;
    assert.deepEqual(change.affectedDepartments, []);
    assert.equal(change.suggestedAction, null);
    assert.match(change.uncertainty, /did not assess/);
  });
});

describe('Empty results', () => {
  it('identical texts: completed with no changes and NO AI call', async () => {
    const project = await newAlphaProject('Identical', 'Budget: 5m.', 'Budget: 5m.');
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 201);
    assert.equal(res.body.comparison.status, 'completed');
    assert.deepEqual(res.body.comparison.changes, []);
    assert.equal(res.body.comparison.aiModel, null);
    assert.equal(fake.calls.length, 0);
  });

  it('only formatting differs and the AI finds nothing: completed with no changes', async () => {
    const project = await newAlphaProject('Formatting', 'Budget: 5m.', 'Budget:   5m.\n');
    fake.respond = (params) => aiResponse(validAnalysis(params, { summary: 'Only whitespace differs.' }));
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.comparison.changes, []);
    assert.match(res.body.comparison.summary, /No changes were found/);
    assert.equal(fake.calls.length, 1);
  });

  it('documents longer than the input limit are refused before any AI call (413)', async () => {
    const long = 'Notes: ' + 'x'.repeat(12_000);
    const project = await newAlphaProject('Too Long', long, long + ' more');
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 413);
    assert.equal(res.body.details.code, 'INPUT_TOO_LARGE');
    assert.equal(fake.calls.length, 0);
  });
});

describe('Database failures', () => {
  it('a MongoDB error returns 500 without details and the server keeps working', async () => {
    const project = await newAlphaProject('DB Failure', 'Budget: 5m.', 'Budget: 6m.');
    const { Comparison } = models;
    const originalCreate = Comparison.create;
    const originalError = console.error;
    Comparison.create = async () => {
      throw new Error('simulated MongoDB outage');
    };
    console.error = () => {};
    try {
      const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
      assert.equal(res.status, 500);
      assert.equal(fake.calls.length, 0);
    } finally {
      Comparison.create = originalCreate;
      console.error = originalError;
    }
    assert.equal((await request(app).get('/api/health')).status, 200);
  });
});

describe('API key protection', () => {
  let KEY;
  before(() => {
    KEY = process.env.OPENAI_API_KEY; // set by startTestServer()
  });

  it('an OpenAI authentication error never exposes the key (response or database)', async () => {
    assert.ok(KEY.startsWith('sk-test-SECRET'));
    const project = await newAlphaProject('Auth Failure', 'Budget: 5m.', 'Budget: 6m.');
    fake.respond = () => {
      // Real OpenAI 401 messages quote part of the key; ours includes the whole key.
      throw OpenAI.APIError.generate(401, { error: { message: `Incorrect API key provided: ${KEY}` } }, undefined, new Headers());
    };
    const res = await compare(project._id, { oldVersion: 1, newVersion: 2 });
    assert.equal(res.status, 503);
    assert.equal(res.body.details.code, 'AI_AUTH_FAILED');
    assert.ok(!res.text.includes(KEY), 'key leaked in response');
    assert.ok(!res.text.includes('sk-test'), 'key fragment leaked in response');

    const stored = await models.Comparison.findById(res.body.details.comparisonId).lean();
    assert.ok(!JSON.stringify(stored).includes('sk-test'), 'key leaked into the database');
  });

  it('no API response anywhere contains the key', async () => {
    const responses = [
      await compare(data.projects.cedar._id, { oldVersion: 1, newVersion: 2 }),
      await request(app).get(`/api/projects/${data.projects.cedar._id}/comparisons`).set(auth('alphaDesigner')),
      await request(app).get('/api/health'),
      await request(app).get('/api/auth/me').set(auth('alphaDesigner')),
    ];
    for (const res of responses) {
      assert.ok(!res.text.includes(KEY));
      assert.ok(!/sk-[A-Za-z0-9-]{8,}/.test(res.text));
    }
  });
});
