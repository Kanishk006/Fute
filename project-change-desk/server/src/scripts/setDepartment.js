// Sets a user's department (server-side only; there is no API for this).
//
//   npm run set-department -- reviewer@alpha.demo Finance
//   npm run set-department -- reviewer@alpha.demo none      (unassign)
//
// Only the department changes. Departments decide who is notified when a
// change is approved.
import { connectDB, disconnectDB } from '../config/db.js';
import { setDepartmentByEmail } from '../services/user.service.js';

async function main() {
  const [email, value] = process.argv.slice(2);
  if (!email || !value) {
    throw new Error('Usage: npm run set-department -- <email> <Design|Marketing|Sales|Construction|Finance|Operations|none>');
  }
  await connectDB();
  const user = await setDepartmentByEmail(email, value.toLowerCase() === 'none' ? null : value);
  console.log(`${user.email} (${user.role}) -> ${user.department ?? 'unassigned'}`);
}

main()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('set-department failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exitCode = 1;
  });
