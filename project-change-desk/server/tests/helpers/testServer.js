// Test helper: starts a throw-away in-memory MongoDB and loads the real
// Express app connected to it. Tests NEVER touch the Atlas database.
//
// Env vars are set BEFORE the app is imported, because config/env.js reads
// them at import time (and dotenv never overrides variables that already exist).
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer, MongoMemoryReplSet } from 'mongodb-memory-server';

export const TEST_PASSWORD = 'test-password-123';

// Always keep the downloaded MongoDB binary in server/node_modules/.cache,
// whether tests are started from server/ or from the project root. Without
// this, running from the root picks a different cache and re-downloads it.
const DOWNLOAD_DIR = fileURLToPath(
  new URL('../../node_modules/.cache/mongodb-memory-server', import.meta.url),
);

// replicaSet: true -> a one-node replica set, which SUPPORTS transactions
// (like Atlas). Default (false) -> a single server WITHOUT transactions.
// The approval tests run against both to cover both consistency modes.
export async function startTestServer({ replicaSet = false } = {}) {
  process.env.MONGOMS_DOWNLOAD_DIR ||= DOWNLOAD_DIR;
  const mongod = replicaSet
    ? await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } })
    : await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongod.getUri('project-change-desk-test');
  process.env.JWT_SECRET = 'test-only-secret-that-is-at-least-32-characters-long';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.MAX_UPLOAD_SIZE_MB = '1'; // small limit so the "too large" test is fast
  // OpenAI: tests inject a fake client (setOpenAIClient). As a safety net, a
  // fake key and an unreachable base URL mean a real client could never reach
  // OpenAI or spend credits, even if a test forgot to inject the fake.
  process.env.OPENAI_API_KEY = 'sk-test-SECRET-KEY-must-never-leak-123456';
  process.env.OPENAI_BASE_URL = 'http://127.0.0.1:9/v1';
  process.env.OPENAI_MODEL = 'gpt-test-model';
  process.env.OPENAI_MAX_RETRIES = '0';
  process.env.OPENAI_MAX_INPUT_CHARS = '20000';

  const { default: app } = await import('../../src/app.js');
  const { connectDB, disconnectDB } = await import('../../src/config/db.js');
  const models = await import('../../src/models/index.js');

  const originalLog = console.log;
  console.log = () => {}; // keep "MongoDB connected" out of the test output
  try {
    await connectDB();
  } finally {
    console.log = originalLog;
  }
  await Promise.all(Object.values(models).map((Model) => Model.init()));

  async function stop() {
    console.log = () => {};
    try {
      await disconnectDB();
    } finally {
      console.log = originalLog;
    }
    await mongod.stop();
  }

  return { app, models, stop };
}

// Same organisations / users / projects as `npm run seed`, plus (test-only)
// one extra Beta project and a Beta DESIGNER, so isolation tests can check a
// user who IS allowed to upload, just not to another organisation's project.
export async function seedTestData({ Organisation, User, Project }) {
  const alpha = await Organisation.create({ name: 'Alpha', slug: 'alpha' });
  const beta = await Organisation.create({ name: 'Beta', slug: 'beta' });

  // Departments follow the seed's defaults: designer -> Design, marketing ->
  // Marketing, reviewers/admins unassigned.
  const users = {};
  for (const [key, name, email, role, org, department] of [
    ['alphaDesigner', 'Alpha Designer', 'designer@alpha.demo', 'designer', alpha, 'Design'],
    ['alphaReviewer', 'Alpha Reviewer', 'reviewer@alpha.demo', 'reviewer', alpha, null],
    ['alphaMarketing', 'Alpha Marketing', 'marketing@alpha.demo', 'marketing', alpha, 'Marketing'],
    ['betaReviewer', 'Beta Reviewer', 'reviewer@beta.demo', 'reviewer', beta, null],
    ['betaDesigner', 'Beta Designer', 'designer@beta.test', 'designer', beta, 'Design'],
    ['alphaAdmin', 'Alpha Admin', 'admin@alpha.demo', 'admin', alpha, null],
    ['betaAdmin', 'Beta Admin', 'admin@beta.demo', 'admin', beta, null],
  ]) {
    users[key] = await User.create({ name, email, role, organisationId: org._id, department, password: TEST_PASSWORD });
  }

  const projects = {
    cedar: await Project.create({ name: 'Cedar Heights', organisationId: alpha._id }),
    maple: await Project.create({ name: 'Maple Court', organisationId: beta._id }),
    birch: await Project.create({ name: 'Birch Lane', organisationId: beta._id }),
  };

  return { orgs: { alpha, beta }, users, projects };
}
