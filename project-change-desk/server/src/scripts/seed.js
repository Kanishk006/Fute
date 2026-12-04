// Seeds demo organisations, users and projects.   Run:  npm run seed
//
// IDEMPOTENT: every record is looked up by its natural key first
// (organisation slug, user email, project name + organisation) and only
// created if missing — so running this twice never creates duplicates.
// Nothing is ever deleted.
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { ROLES } from '../config/roles.js';
import { DEFAULT_DEPARTMENT_BY_ROLE } from '../config/departments.js';
import { Organisation, User, Project, Document } from '../models/index.js';
import { applyDefaultDepartments } from '../services/user.service.js';

const ORGANISATIONS = [
  { name: 'Alpha', slug: 'alpha' },
  { name: 'Beta', slug: 'beta' },
];

const USERS = [
  { name: 'Alpha Designer', email: 'designer@alpha.demo', role: ROLES.DESIGNER, orgSlug: 'alpha' },
  { name: 'Alpha Reviewer', email: 'reviewer@alpha.demo', role: ROLES.REVIEWER, orgSlug: 'alpha' },
  { name: 'Alpha Marketing', email: 'marketing@alpha.demo', role: ROLES.MARKETING, orgSlug: 'alpha' },
  { name: 'Beta Reviewer', email: 'reviewer@beta.demo', role: ROLES.REVIEWER, orgSlug: 'beta' },
  // Separate admin accounts (department management only). No existing user is promoted.
  { name: 'Alpha Admin', email: 'admin@alpha.demo', role: ROLES.ADMIN, orgSlug: 'alpha' },
  { name: 'Beta Admin', email: 'admin@beta.demo', role: ROLES.ADMIN, orgSlug: 'beta' },
];

const PROJECTS = [
  { name: 'Cedar Heights', description: 'Demo project for the Alpha organisation.', orgSlug: 'alpha' },
  { name: 'Maple Court', description: 'Demo project for the Beta organisation.', orgSlug: 'beta' },
];

// Small helper so the output reads: "created  organisation  alpha"
const log = (action, kind, label) => console.log(`  ${action.padEnd(9)} ${kind.padEnd(13)} ${label}`);

async function seedOrganisations() {
  const bySlug = {};
  for (const { name, slug } of ORGANISATIONS) {
    let org = await Organisation.findOne({ slug });
    if (org) {
      log('exists', 'organisation', slug);
    } else {
      org = await Organisation.create({ name, slug }); // branding/approvalSettings use defaults
      log('created', 'organisation', slug);
    }
    bySlug[slug] = org;
  }
  return bySlug;
}

async function seedUsers(orgsBySlug, demoPassword) {
  for (const { name, email, role, orgSlug } of USERS) {
    const organisationId = orgsBySlug[orgSlug]._id;
    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      // The pre-save hook in User.js hashes the password.
      // New users get their role's default department (designer -> Design,
      // marketing -> Marketing; reviewers/admins stay unassigned).
      const department = DEFAULT_DEPARTMENT_BY_ROLE[role] ?? null;
      await User.create({ name, email, role, organisationId, department, password: demoPassword });
      log('created', 'user', email);
      continue;
    }

    // Keep the demo account matching the seed definition. Only fields that
    // differ are touched, so a normal rerun changes nothing. The department is
    // NOT reset here: an admin's assignment is kept.
    let changed = false;
    if (user.name !== name) { user.name = name; changed = true; }
    if (user.role !== role) { user.role = role; changed = true; }
    if (!user.organisationId.equals(organisationId)) { user.organisationId = organisationId; changed = true; }
    if (!(await user.comparePassword(demoPassword))) {
      user.password = demoPassword; // DEMO_PASSWORD was changed in .env -> re-hash
      changed = true;
    }

    if (changed) {
      await user.save();
      log('updated', 'user', email);
    } else {
      log('exists', 'user', email);
    }
  }
}

async function seedProjects(orgsBySlug) {
  for (const { name, description, orgSlug } of PROJECTS) {
    const organisationId = orgsBySlug[orgSlug]._id;
    const existing = await Project.findOne({ organisationId, name });
    if (existing) {
      log('exists', 'project', `${name} (${orgSlug})`);
    } else {
      await Project.create({ name, description, organisationId });
      log('created', 'project', `${name} (${orgSlug})`);
    }
  }
}

async function printSummary(orgsBySlug) {
  console.log('\nSummary:');
  for (const [slug, org] of Object.entries(orgsBySlug)) {
    const [users, projects, documents] = await Promise.all([
      User.countDocuments({ organisationId: org._id }),
      Project.countDocuments({ organisationId: org._id }),
      Document.countDocuments({ organisationId: org._id }),
    ]);
    console.log(`  ${slug.padEnd(6)} users: ${users}  projects: ${projects}  documents: ${documents}`);
  }
}

async function main() {
  const demoPassword = env.demoPassword;
  if (!demoPassword) {
    throw new Error('DEMO_PASSWORD is not set. Add it to server/.env (at least 8 characters).');
  }
  if (demoPassword.length < 8) {
    throw new Error('DEMO_PASSWORD must be at least 8 characters long.');
  }

  await connectDB();

  // Make sure all indexes (including the unique ones) exist before inserting,
  // so the database itself rejects duplicates. This only ADDS missing indexes.
  await Promise.all([Organisation, User, Project, Document].map((Model) => Model.init()));

  console.log('\nSeeding...');
  const orgsBySlug = await seedOrganisations();
  // Existing users without a department field get the safe default first.
  const migrated = await applyDefaultDepartments({ apply: true });
  for (const m of migrated) log('updated', 'department', `${m.email} -> ${m.department ?? 'unassigned'}`);
  await seedUsers(orgsBySlug, demoPassword);
  await seedProjects(orgsBySlug);
  await printSummary(orgsBySlug);
  console.log('\nSeed complete. Demo accounts use the DEMO_PASSWORD value from server/.env');
}

main()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('\nSeed failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exitCode = 1;
  });
