# Departments

Every user belongs to **one organisation** and can belong to **one department** within it:
**Design, Marketing, Sales, Construction, Finance or Operations**, or none ("Unassigned").

- A **role** decides what someone may **do**: designer, reviewer or marketing (read-only).
- A **department** decides which approved changes **concern** them, and so who is notified.

## Setting departments

There is **no API endpoint and no screen** for changing departments, roles or organisations, so
nobody can change their own, or anyone else's, from the app.

Departments are set on the server only:

1. **Defaults:** `npm run seed` and `npm run migrate:departments` give designers **Design** and
   marketing users **Marketing**. Reviewers stay **Unassigned**; we don't guess, so reviewers are
   not assumed to belong to Design.
2. **Explicit assignment** with a server-side command:

   ```bash
   cd server
   npm run set-department -- reviewer@alpha.demo Finance
   npm run set-department -- reviewer@alpha.demo none      # back to unassigned
   ```

   Only the department changes; role, organisation and password are never touched. An unknown
   department or email is refused.

The change takes effect for the next approval. Role and department are read from the database on
every request, so existing logins keep working.

`GET /api/auth/me` and the login response include `department`. The sidebar and dashboard show it.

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
| reviewer | **Unassigned** |

```bash
cd server
npm run migrate:departments              # dry run: lists what would change, writes nothing
npm run migrate:departments -- --apply   # applies it
```

- Only users **without** a `department` field are touched, so a department set with
  `set-department` (including "none") is never overwritten. Running it again does nothing.
- `npm run seed` runs the same migration first, gives new demo users their role's default, and
  never resets an assigned department.
- Nothing is deleted.

> **Your Atlas database has not been migrated.** As of this step none of its 4 users has a
> department field. Run the dry run, check the output, then `-- --apply` (or `npm run seed`).

## Limitations

- One department per user. Someone working across two departments can't be modelled yet.
- Departments can only be changed by someone with server access (by design, no in-app
  administration).
- Department changes aren't recorded in an audit history (only approval decisions are).
- With the current demo accounts, only Design (Alpha Designer) and Marketing (Alpha Marketing)
  have members. Use `set-department` to put someone in Sales, Construction, Finance or Operations.
