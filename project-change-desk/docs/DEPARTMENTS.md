# Departments and administration

Every user belongs to **one organisation** and can belong to **one department** within it:
**Design, Marketing, Sales, Construction, Finance or Operations**, or none ("Unassigned").

- A **role** decides what someone may **do**: designer, reviewer, marketing (read-only) or admin.
- A **department** decides which approved changes **concern** them, and so who is notified.

## Who can change departments

Only users with the new **admin** role, and only for people in **their own organisation**.

| Role | Upload / compare | Approve / reject | Assign departments |
| --- | --- | --- | --- |
| designer | ✅ | ❌ | ❌ |
| reviewer | ❌ | ✅ | ❌ |
| marketing | ❌ | ❌ | ❌ |
| **admin** | ❌ | ❌ | ✅ (own organisation) |

Design choices:

- **Admins manage departments only.** They can read projects, reviews and feeds like any member,
  but can't upload, compare or approve. The tests check all three return `403`.
- **No existing user was promoted.** The demo seed adds two *new* accounts, `admin@alpha.demo` and
  `admin@beta.demo`, using the usual `DEMO_PASSWORD`.
- **The admin role can't be granted through the API.** New admins are created only on the server:

  ```bash
  cd server
  ADMIN_PASSWORD='a-strong-password' npm run create-admin -- --org alpha --email ops.admin@alpha.demo --name "Ops Admin"
  ```

  The script refuses an email that already exists, so it can never turn an existing user into an
  admin. The password comes from an environment variable, not the command line, so it doesn't end
  up in shell history.
- **Only the department can be changed.** `PATCH /api/users/:userId/department` accepts exactly
  `{ "department": "<Department>" | null }`. Any other field (`role`, `organisationId`, …) gives
  `400`. A user id from another organisation gives `404`.
- There is **no "edit my profile" endpoint**, so nobody can change their own role, organisation or
  department.
- Existing JWTs keep working: the role and department are read from the database on every request.

### API

| Method | Endpoint | Who | Notes |
| --- | --- | --- | --- |
| GET | `/api/users` | admin | Users of the admin's organisation (`id, name, email, role, department`) plus the list of departments |
| PATCH | `/api/users/:userId/department` | admin | Body `{ "department": "Finance" }`, or `null` to unassign |

`GET /api/auth/me` and the login response now also include `department`.

### Team page

Admins see **Team** in the navigation. It shows:

- **department coverage**: how many members each department has, with departments that have no
  members highlighted, because nobody would be notified for them;
- every member with their role and a department selector (Save is enabled only after a change).

Other roles don't see the menu item, and opening `/team` directly shows an "access denied" message.

## Notification recipients

When a change is **approved**, these users **in the same organisation** get one notification each:

1. everyone whose **department** is one of the change's affected departments (all six departments
   work), and
2. the **designer who ran the comparison**.

The approving reviewer is never notified about their own decision. **Rejected changes notify
nobody.** Users from another organisation are never selected: the query is filtered by
`organisationId`.

**No duplicates:**

- the recipients come from a single query, so each user appears once, even if they match several
  affected departments, or are both in a department and the comparison's author;
- the unique index `{ recipientId, changeId, type }` guarantees it in the database as well.

The notification's `reason` says why the user was notified (`affected-department` or
`comparison-author`), and `departments` lists the affected departments.

## Migration and defaults

Users created before departments existed have **no** `department` field. They are treated as
*unassigned* until migrated, and nothing breaks in the meantime.

| Role | Default department |
| --- | --- |
| designer | Design |
| marketing | Marketing |
| reviewer | **Unassigned**: no guess (reviewers are not assumed to belong to Design) |
| admin | Unassigned |

To migrate an existing database:

```bash
cd server
npm run migrate:departments              # dry run: lists what would change, writes nothing
npm run migrate:departments -- --apply   # applies it
```

- Only users **without** a `department` field are touched, so an admin's assignment (including an
  explicit "Unassigned") is never overwritten. Running it again does nothing.
- `npm run seed` runs the same migration first, gives new demo users their role's default, and
  never resets a department an admin has assigned.
- Nothing is deleted.

> **Your Atlas database has not been migrated automatically.** Run the dry run, check the output,
> then `-- --apply`, or just run `npm run seed`, which also creates the two admin accounts.

## Limitations

- One department per user. Someone working across two departments can't be modelled yet.
- Department changes aren't recorded in an audit history (only approval decisions are).
- Admins are per organisation. There is no super-admin across organisations, by design.
