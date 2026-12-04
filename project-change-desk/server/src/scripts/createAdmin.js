// Creates a NEW admin account (department management for one organisation).
//
//   ADMIN_PASSWORD=... npm run create-admin -- --org alpha --email ops.admin@alpha.demo --name "Ops Admin"
//
// Safety rules:
// - Server-side only: there is no API endpoint that grants the admin role.
// - Never promotes an existing user: if the email exists, it stops.
// - The password comes from the ADMIN_PASSWORD environment variable (never a
//   command-line argument, which could end up in shell history).
import { connectDB, disconnectDB } from '../config/db.js';
import { ROLES } from '../config/roles.js';
import { DEPARTMENTS } from '../config/departments.js';
import { Organisation, User } from '../models/index.js';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const slug = arg('org');
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim();
  const department = arg('department') ?? null;
  const password = process.env.ADMIN_PASSWORD;

  if (!slug || !email || !name) {
    throw new Error('Usage: ADMIN_PASSWORD=... npm run create-admin -- --org <slug> --email <email> --name "<name>" [--department <Department>]');
  }
  if (!password || password.length < 8) throw new Error('Set ADMIN_PASSWORD (at least 8 characters)');
  if (department && !DEPARTMENTS.includes(department)) {
    throw new Error(`--department must be one of: ${DEPARTMENTS.join(', ')}`);
  }

  await connectDB();
  const org = await Organisation.findOne({ slug }).lean();
  if (!org) throw new Error(`Organisation "${slug}" not found`);
  if (await User.exists({ email })) {
    throw new Error(`A user with email ${email} already exists. Existing users are never promoted to admin`);
  }

  await User.create({ name, email, password, role: ROLES.ADMIN, organisationId: org._id, department });
  console.log(`Created admin ${email} for organisation "${org.name}".`);
}

main()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('create-admin failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exitCode = 1;
  });
