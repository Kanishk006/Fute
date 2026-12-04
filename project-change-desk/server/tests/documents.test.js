// Integration tests for document upload and version history.
// Real Express app + real models + in-memory MongoDB (see helpers/testServer.js).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startTestServer, seedTestData, TEST_PASSWORD } from './helpers/testServer.js';
import { makePdf } from './helpers/makePdf.js';

// Fictional assessment text (Alpha / Cedar Heights).
const CEDAR_V1 =
  'Project: Cedar Heights (fictional). Entrance facade: limestone. Clubhouse area: 1,200 sqm. ' +
  'Sales gallery opening: 15 March 2027. Apartment mix: 2 and 3 BHK.';
const CEDAR_V2 =
  'Project: Cedar Heights (fictional). Entrance facade: terracotta. Clubhouse area: 1,350 sqm. ' +
  'Sales gallery opening: 22 March 2027. Apartment mix: 2 and 3 BHK.';

let app, models, stop, data;
const tokens = {};

before(async () => {
  ({ app, models, stop } = await startTestServer());
  data = await seedTestData(models);
  for (const [key, email] of Object.entries({
    alphaDesigner: 'designer@alpha.demo',
    alphaReviewer: 'reviewer@alpha.demo',
    alphaMarketing: 'marketing@alpha.demo',
    betaDesigner: 'designer@beta.test',
    betaReviewer: 'reviewer@beta.demo',
  })) {
    const res = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    assert.equal(res.status, 200, `login failed for ${email}`);
    tokens[key] = res.body.token;
  }
});
after(async () => stop?.());

const docsUrl = (projectId) => `/api/projects/${projectId}/documents`;

function upload(token, projectId, buffer, filename, contentType) {
  const req = request(app).post(docsUrl(projectId));
  if (token) req.set('Authorization', `Bearer ${token}`);
  return req.attach('file', buffer, contentType ? { filename, contentType } : { filename });
}
const txt = (text) => Buffer.from(text, 'utf8');
const countDocs = (filter = {}) => models.Document.countDocuments(filter);

describe('Uploading documents', () => {
  it('designer uploads a TXT document -> version 1 with metadata', async () => {
    const res = await upload(tokens.alphaDesigner, data.projects.cedar._id, txt(CEDAR_V1), 'cedar-heights-v1.txt', 'text/plain');

    assert.equal(res.status, 201, res.text);
    const doc = res.body.document;
    assert.equal(doc.version, 1);
    assert.equal(doc.fileName, 'cedar-heights-v1.txt');
    assert.equal(doc.fileType, 'txt');
    assert.equal(doc.characterCount, CEDAR_V1.length);
    assert.equal(doc.projectId, String(data.projects.cedar._id));
    assert.deepEqual(doc.uploadedBy, { id: String(data.users.alphaDesigner._id), name: 'Alpha Designer' });
    assert.ok(!Number.isNaN(Date.parse(doc.uploadedAt)));
    // Metadata only: no text, no tenant internals.
    assert.equal(doc.content, undefined);
    assert.equal(doc.organisationId, undefined);

    const stored = await models.Document.findById(doc.id).lean();
    assert.equal(stored.content, CEDAR_V1, 'extracted text is stored exactly');
    assert.equal(String(stored.organisationId), String(data.orgs.alpha._id));
  });

  it('second upload becomes version 2 and version 1 stays unchanged', async () => {
    const before = await models.Document.findOne({ projectId: data.projects.cedar._id, version: 1 }).lean();

    const res = await upload(tokens.alphaDesigner, data.projects.cedar._id, txt(CEDAR_V2), 'cedar-heights-v2.txt');
    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.document.version, 2);

    const after = await models.Document.findOne({ projectId: data.projects.cedar._id, version: 1 }).lean();
    assert.deepEqual(after, before, 'version 1 must not change');
    assert.equal(await countDocs({ projectId: data.projects.cedar._id }), 2);
  });

  it('designer uploads a text-based PDF -> next version with extracted text', async () => {
    const pdf = makePdf(['Project: Cedar Heights (fictional).', 'Entrance facade: terracotta.']);
    const res = await upload(tokens.alphaDesigner, data.projects.cedar._id, pdf, 'brief.pdf', 'application/pdf');

    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.document.version, 3);
    assert.equal(res.body.document.fileType, 'pdf');
    const stored = await models.Document.findById(res.body.document.id).lean();
    assert.match(stored.content, /Cedar Heights \(fictional\)/);
    assert.match(stored.content, /terracotta/);
  });

  it('accepts a generic browser MIME type when the content is valid', async () => {
    const project = await models.Project.create({ name: 'Mime Test', organisationId: data.orgs.alpha._id });
    const res = await upload(tokens.alphaDesigner, project._id, txt('Plain text'), 'notes.txt', 'application/octet-stream');
    assert.equal(res.status, 201, res.text);
  });

  it('concurrent uploads get unique, consecutive version numbers', async () => {
    const project = await models.Project.create({ name: 'Concurrency Test', organisationId: data.orgs.alpha._id });
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        upload(tokens.alphaDesigner, project._id, txt(`Draft number ${i}`), `draft-${i}.txt`),
      ),
    );

    results.forEach((r) => assert.equal(r.status, 201, r.text));
    const versions = results.map((r) => r.body.document.version).sort((a, b) => a - b);
    assert.deepEqual(versions, [1, 2, 3, 4, 5, 6]);
  });
});

describe('Upload permissions', () => {
  it('reviewer cannot upload (403) and nothing is saved', async () => {
    const countBefore = await countDocs();
    const res = await upload(tokens.alphaReviewer, data.projects.cedar._id, txt('x y z'), 'r.txt');
    assert.equal(res.status, 403);
    assert.equal(await countDocs(), countBefore);
  });

  it('marketing cannot upload (403)', async () => {
    const res = await upload(tokens.alphaMarketing, data.projects.cedar._id, txt('x y z'), 'm.txt');
    assert.equal(res.status, 403);
  });

  it('unauthenticated upload is rejected (401)', async () => {
    const res = await upload(null, data.projects.cedar._id, txt('x y z'), 'anon.txt');
    assert.equal(res.status, 401);
  });

  it('Beta designer cannot upload to the Alpha project (404) and nothing is saved', async () => {
    const countBefore = await countDocs({ projectId: data.projects.cedar._id });
    const res = await upload(tokens.betaDesigner, data.projects.cedar._id, txt('hijack'), 'evil.txt');
    assert.equal(res.status, 404);
    assert.equal(res.body.message, 'Project not found');
    assert.equal(await countDocs({ projectId: data.projects.cedar._id }), countBefore);
  });

  it('Beta designer CAN upload to their own Beta project', async () => {
    const res = await upload(tokens.betaDesigner, data.projects.maple._id, txt('Maple Court test brief'), 'maple.txt');
    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.document.version, 1);
  });

  it('organisationId in the form body is ignored', async () => {
    const res = await request(app)
      .post(docsUrl(data.projects.maple._id))
      .set('Authorization', `Bearer ${tokens.betaDesigner}`)
      .field('organisationId', String(data.orgs.alpha._id))
      .attach('file', txt('Second Maple brief'), 'maple2.txt');
    assert.equal(res.status, 201, res.text);
    const stored = await models.Document.findById(res.body.document.id).lean();
    assert.equal(String(stored.organisationId), String(data.orgs.beta._id));
  });

  it('missing or malformed project id -> 404', async () => {
    const missing = await upload(tokens.alphaDesigner, '64b000000000000000000000', txt('x y z'), 'a.txt');
    assert.equal(missing.status, 404);
    const malformed = await upload(tokens.alphaDesigner, 'not-an-id', txt('x y z'), 'a.txt');
    assert.equal(malformed.status, 404);
  });
});

describe('File validation (nothing is saved for invalid files)', () => {
  let countBefore;
  before(async () => {
    countBefore = await countDocs();
  });
  after(async () => {
    assert.equal(await countDocs(), countBefore, 'a rejected upload created a record');
  });

  const cases = [
    ['unsupported extension (.exe)', () => [txt('MZ fake program'), 'setup.exe'], 415],
    ['unsupported extension (.docx)', () => [txt('fake word'), 'brief.docx'], 415],
    ['MIME type contradicting the extension', () => [txt('hello world'), 'notes.txt', 'image/png'], 415],
    ['binary image renamed to .txt', () => [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), 'photo.txt'], 400],
    ['text file with NUL bytes', () => [Buffer.from('abc\u0000def'), 'weird.txt'], 400],
    ['invalid UTF-8 text', () => [Buffer.from([0x48, 0x69, 0xc3, 0x28]), 'bad.txt'], 400],
    ['PDF renamed to .txt', () => [makePdf(['hello']), 'sneaky.txt'], 400],
    ['text file renamed to .pdf', () => [txt('I am not a PDF'), 'fake.pdf', 'application/pdf'], 400],
    ['corrupt PDF with a valid header', () => [Buffer.from('%PDF-1.4\nthis is not really a pdf'), 'broken.pdf'], 422],
    ['PDF with no extractable text (scanned)', () => [makePdf([]), 'scanned.pdf'], 422],
    ['PDF with only punctuation', () => [makePdf(['. , - ;']), 'dots.pdf'], 422],
    ['empty file', () => [Buffer.alloc(0), 'empty.txt'], 400],
    ['whitespace-only text', () => [txt('   \n\t  \r\n '), 'blank.txt'], 400],
    ['file over the size limit', () => [Buffer.alloc(1024 * 1024 + 10, 'a'), 'huge.txt'], 413],
  ];

  for (const [label, makeArgs, expected] of cases) {
    it(`rejects ${label} with ${expected}`, async () => {
      const [buffer, name, mime] = makeArgs();
      const res = await upload(tokens.alphaDesigner, data.projects.cedar._id, buffer, name, mime);
      assert.equal(res.status, expected, `${label}: ${res.text}`);
      assert.equal(res.body.success, false);
      assert.ok(res.body.message);
    });
  }

  it('rejects a request with no file (400)', async () => {
    const res = await request(app)
      .post(docsUrl(data.projects.cedar._id))
      .set('Authorization', `Bearer ${tokens.alphaDesigner}`)
      .field('note', 'forgot the file');
    assert.equal(res.status, 400);
    assert.match(res.body.message, /No file uploaded/);
  });

  it('rejects a file sent in the wrong form field (400)', async () => {
    const res = await request(app)
      .post(docsUrl(data.projects.cedar._id))
      .set('Authorization', `Bearer ${tokens.alphaDesigner}`)
      .attach('document', txt('wrong field'), 'a.txt');
    assert.equal(res.status, 400);
  });
});

describe('Version history and reading versions', () => {
  it('lists versions newest first with uploader name and timestamp, without content', async () => {
    const res = await request(app)
      .get(docsUrl(data.projects.cedar._id))
      .set('Authorization', `Bearer ${tokens.alphaReviewer}`); // any role may read

    assert.equal(res.status, 200);
    assert.equal(res.body.project.name, 'Cedar Heights');
    assert.deepEqual(res.body.documents.map((d) => d.version), [3, 2, 1]);
    for (const doc of res.body.documents) {
      assert.equal(doc.uploadedBy.name, 'Alpha Designer');
      assert.ok(doc.uploadedAt);
      assert.equal(doc.content, undefined);
    }
  });

  it('returns one version with its original extracted text', async () => {
    const list = await request(app).get(docsUrl(data.projects.cedar._id)).set('Authorization', `Bearer ${tokens.alphaMarketing}`);
    const v1 = list.body.documents.find((d) => d.version === 1);

    const res = await request(app)
      .get(`${docsUrl(data.projects.cedar._id)}/${v1.id}`)
      .set('Authorization', `Bearer ${tokens.alphaMarketing}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.document.content, CEDAR_V1);
    assert.equal(res.body.document.fileName, 'cedar-heights-v1.txt');
  });

  it('history is organisation-scoped: Beta cannot list Alpha documents', async () => {
    const res = await request(app).get(docsUrl(data.projects.cedar._id)).set('Authorization', `Bearer ${tokens.betaReviewer}`);
    assert.equal(res.status, 404);
  });

  it('Beta history contains only Beta documents', async () => {
    const res = await request(app).get(docsUrl(data.projects.maple._id)).set('Authorization', `Bearer ${tokens.betaReviewer}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.documents.map((d) => d.fileName), ['maple2.txt', 'maple.txt']);
  });

  it('Beta cannot read an Alpha document, even via their own project URL', async () => {
    const alphaDoc = await models.Document.findOne({ projectId: data.projects.cedar._id }).lean();
    const viaAlpha = await request(app)
      .get(`${docsUrl(data.projects.cedar._id)}/${alphaDoc._id}`)
      .set('Authorization', `Bearer ${tokens.betaReviewer}`);
    const viaBeta = await request(app)
      .get(`${docsUrl(data.projects.maple._id)}/${alphaDoc._id}`)
      .set('Authorization', `Bearer ${tokens.betaReviewer}`);
    assert.equal(viaAlpha.status, 404);
    assert.equal(viaBeta.status, 404);
    assert.ok(!JSON.stringify(viaBeta.body).includes('limestone'));
  });

  it('unknown or malformed document id -> 404', async () => {
    const auth = { Authorization: `Bearer ${tokens.alphaReviewer}` };
    assert.equal((await request(app).get(`${docsUrl(data.projects.cedar._id)}/64b000000000000000000000`).set(auth)).status, 404);
    assert.equal((await request(app).get(`${docsUrl(data.projects.cedar._id)}/nope`).set(auth)).status, 404);
  });

  it('history requires authentication', async () => {
    assert.equal((await request(app).get(docsUrl(data.projects.cedar._id))).status, 401);
  });
});

describe('Integrity safeguards', () => {
  it('the database rejects a duplicate version number for the same project', async () => {
    await assert.rejects(
      models.Document.create({
        projectId: data.projects.cedar._id,
        organisationId: data.orgs.alpha._id,
        version: 1,
        fileName: 'dup.txt',
        content: 'duplicate',
        uploadedBy: data.users.alphaDesigner._id,
      }),
      (err) => err.code === 11000,
    );
  });

  it('existing versions cannot be modified through Mongoose', async () => {
    const filter = { projectId: data.projects.cedar._id, version: 1 };
    await assert.rejects(models.Document.updateOne(filter, { content: 'tampered' }), /immutable/);
    await assert.rejects(models.Document.findOneAndUpdate(filter, { content: 'tampered' }), /immutable/);
    const doc = await models.Document.findOne(filter);
    doc.content = 'tampered';
    await assert.rejects(doc.save(), /immutable/);
    assert.equal((await models.Document.findOne(filter).lean()).content, CEDAR_V1);
  });

  it('a database error returns 500, saves nothing, and the server keeps working', async () => {
    const { Document } = models;
    const originalCreate = Document.create;
    const originalConsoleError = console.error;
    Document.create = async () => {
      throw new Error('simulated database outage');
    };
    console.error = () => {}; // the error handler logs 500s; keep test output clean
    const countBefore = await countDocs();
    try {
      const res = await upload(tokens.alphaDesigner, data.projects.cedar._id, txt('during outage'), 'outage.txt');
      assert.equal(res.status, 500);
      assert.equal(res.body.success, false);
    } finally {
      Document.create = originalCreate;
      console.error = originalConsoleError;
    }
    assert.equal(await countDocs(), countBefore);

    const health = await request(app).get('/api/health');
    assert.equal(health.status, 200);
  });

  it('no response leaks password hashes', async () => {
    const res = await request(app).get(docsUrl(data.projects.cedar._id)).set('Authorization', `Bearer ${tokens.alphaReviewer}`);
    assert.doesNotMatch(JSON.stringify(res.body), /\$2[aby]\$|"password"/);
  });
});
