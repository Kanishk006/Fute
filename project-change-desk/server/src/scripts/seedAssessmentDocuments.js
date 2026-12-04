// DEVELOPMENT-ONLY: loads the fictional assessment documents
//   fixtures/assessment/cedar-heights-v1.txt  -> Alpha / Cedar Heights / version 1
//   fixtures/assessment/cedar-heights-v2.txt  -> Alpha / Cedar Heights / version 2
//
//   npm run seed:documents              -> DRY RUN: only shows what would happen
//   npm run seed:documents -- --apply   -> actually inserts the missing versions
//
// Safety rules:
// - Never runs when NODE_ENV=production.
// - Writes nothing without --apply, so it can't silently insert into Atlas.
// - Idempotent: versions that already match a fixture are skipped.
// - Only inserts fixture N as version N. If Cedar Heights already has different
//   documents (e.g. uploaded by hand), it stops instead of creating confusing
//   version numbers.
// - Uses the same validation + versioning code as the upload API.
import { readFile } from 'node:fs/promises';
import { isProduction } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { Organisation, Project, User, Document } from '../models/index.js';
import { extractDocumentText } from '../services/textExtraction.service.js';
import { createDocumentVersion } from '../services/document.service.js';

const FIXTURES = ['cedar-heights-v1.txt', 'cedar-heights-v2.txt'];
const FIXTURE_DIR = new URL('../../fixtures/assessment/', import.meta.url);
const APPLY = process.argv.includes('--apply');

async function loadFixture(fileName) {
  const buffer = await readFile(new URL(fileName, FIXTURE_DIR));
  // Same checks a real upload goes through.
  const { fileType, content } = await extractDocumentText({
    originalname: fileName,
    mimetype: 'text/plain',
    buffer,
    size: buffer.length,
  });
  return { fileName, fileType, content, size: buffer.length };
}

async function main() {
  if (isProduction) {
    throw new Error('Refusing to load assessment fixtures when NODE_ENV=production');
  }
  console.log(APPLY ? 'Mode: APPLY (will write to the database)' : 'Mode: DRY RUN (nothing is written; add -- --apply to insert)');

  const fixtures = await Promise.all(FIXTURES.map(loadFixture));

  await connectDB();
  const alpha = await Organisation.findOne({ slug: 'alpha' }).lean();
  const project = alpha && (await Project.findOne({ organisationId: alpha._id, name: 'Cedar Heights' }).lean());
  const designer = await User.findOne({ email: 'designer@alpha.demo' }).lean();
  if (!alpha || !project || !designer || !designer.organisationId.equals(alpha._id)) {
    throw new Error('Alpha / Cedar Heights / designer@alpha.demo not found. Run `npm run seed` first');
  }

  const existing = await Document.find({ projectId: project._id, organisationId: alpha._id })
    .sort({ version: 1 })
    .select('version fileName content')
    .lean();

  // Existing versions must be exactly the fixtures, in order (a "prefix" of them).
  for (const [i, doc] of existing.entries()) {
    const fixture = fixtures[i];
    if (!fixture || doc.version !== i + 1 || doc.content !== fixture.content) {
      throw new Error(
        `Cedar Heights already has other documents (version ${doc.version}: ${doc.fileName}). ` +
          'Not adding fixtures, to avoid mixing them with real uploads',
      );
    }
    console.log(`  exists        v${doc.version}  ${doc.fileName}`);
  }

  for (const fixture of fixtures.slice(existing.length)) {
    const expected = fixtures.indexOf(fixture) + 1;
    if (!APPLY) {
      console.log(`  would create  v${expected}  ${fixture.fileName}`);
      continue;
    }
    const doc = await createDocumentVersion({
      project,
      user: { id: designer._id, organisationId: alpha._id },
      file: { originalname: fixture.fileName, size: fixture.size },
      fileType: fixture.fileType,
      content: fixture.content,
    });
    if (doc.version !== expected) {
      // Only possible if someone uploaded at the same moment. Report it; never delete data.
      console.warn(`  WARNING: ${fixture.fileName} was saved as v${doc.version} (expected v${expected})`);
    }
    console.log(`  created       v${doc.version}  ${fixture.fileName}`);
  }

  console.log(APPLY ? '\nDone.' : '\nDry run complete. Nothing was written.');
}

main()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('\nFixture load failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exitCode = 1;
  });
