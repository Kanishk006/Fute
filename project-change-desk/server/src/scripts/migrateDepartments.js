// MIGRATION: give existing users a default department.
//
//   npm run migrate:departments              -> DRY RUN: shows what would change
//   npm run migrate:departments -- --apply   -> applies it
//
// Only users WITHOUT a department field are changed:
//   designer -> Design, marketing -> Marketing, reviewer/admin -> unassigned (null)
// Users that already have a department (or an explicit "unassigned" set by an
// admin) are never touched. Nothing is deleted. Safe to run repeatedly.
import { connectDB, disconnectDB } from '../config/db.js';
import { applyDefaultDepartments } from '../services/user.service.js';

const APPLY = process.argv.includes('--apply');

async function main() {
  console.log(APPLY ? 'Mode: APPLY' : 'Mode: DRY RUN (add -- --apply to write)');
  await connectDB();
  const plan = await applyDefaultDepartments({ apply: APPLY });
  if (plan.length === 0) {
    console.log('All users already have a department field. Nothing to do.');
    return;
  }
  for (const p of plan) {
    console.log(`  ${APPLY ? 'set  ' : 'would set'}  ${p.email.padEnd(28)} ${p.role.padEnd(10)} -> ${p.department ?? 'unassigned'}`);
  }
  console.log(APPLY ? `\n${plan.length} user(s) updated.` : '\nDry run complete. Nothing was written.');
}

main()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('Migration failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exitCode = 1;
  });
