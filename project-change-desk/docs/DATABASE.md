# Database foundation

Project Change Desk stores its data in **MongoDB Atlas** and talks to it through **Mongoose**.
This guide explains the data model, how tenant isolation works, and how to set up, seed and
check the database.

## The big idea: organisations are tenants

Several companies (organisations) share one app and one database. Each must only ever see
its own data. To make that possible, **every record that belongs to a company carries an
`organisationId`** pointing at its Organisation.

```
Organisation (Alpha)
├── User      designer@alpha.demo   organisationId → Alpha
├── User      reviewer@alpha.demo   organisationId → Alpha
├── User      marketing@alpha.demo  organisationId → Alpha
└── Project   Cedar Heights         organisationId → Alpha
    └── Document  version 1, 2, 3 … projectId → Cedar Heights, organisationId → Alpha

Organisation (Beta)
├── User      reviewer@beta.demo    organisationId → Beta
└── Project   Maple Court           organisationId → Beta
```

## Models

All models live in `server/src/models/` and can be imported from `server/src/models/index.js`.

### Organisation (`organisations` collection)

One customer company (tenant).

| Field | Type | Notes |
| --- | --- | --- |
| `name` | String | Required, e.g. "Alpha" |
| `slug` | String | Required, **unique**, lowercase URL-friendly id, e.g. `alpha` |
| `branding.logoUrl` | String | Optional, default `''` |
| `branding.primaryColor` / `accentColor` | String | Hex colours, with defaults |
| `approvalSettings.requiredApprovals` | Number | How many approvals a change needs (default 1) |
| `approvalSettings.approverRoles` | [String] | Roles allowed to approve (default `['reviewer']`) |
| `approvalSettings.allowSelfApproval` | Boolean | Can an uploader approve their own version (default `false`) |
| `createdAt`, `updatedAt` | Date | Added automatically (`timestamps`) |

Branding and approval settings are stored but not used yet. They come into play in the
UI and approval steps.

### User (`users` collection)

A person who belongs to one organisation and has one role in it.

| Field | Type | Notes |
| --- | --- | --- |
| `name` | String | Required |
| `email` | String | Required, **unique across the platform**, stored lowercase |
| `password` | String | bcrypt hash, **never plain text**; hidden from queries by default (`select: false`) |
| `role` | String | `designer`, `reviewer` or `marketing` (list in `server/src/config/roles.js`) |
| `organisationId` | ObjectId → Organisation | Required |
| `createdAt`, `updatedAt` | Date | Automatic |

- **Password hashing:** a `pre('save')` hook hashes the password with bcrypt (10 salt rounds)
  whenever it is new or changed. It runs on `.save()` / `.create()` only, so always change a
  password with `user.password = '...'; await user.save();`, not with `updateOne`.
- `user.comparePassword(plain)` checks a password against the hash. The login step will use it.
  The user must be loaded with `.select('+password')`.
- `toJSON()` strips the password, so a user object can't leak it into an API response by accident.
- Email is unique globally, not per organisation. That way a login email identifies exactly
  one account, and that account's organisation.

### Project (`projects` collection)

A real-estate project owned by one organisation.

| Field | Type | Notes |
| --- | --- | --- |
| `name` | String | Required |
| `description` | String | Optional |
| `organisationId` | ObjectId → Organisation | Required |
| `currentApprovedVersion` | Number or `null` | `version` of the currently approved Document. `null` until something is approved |
| `createdAt`, `updatedAt` | Date | Automatic |

### Document (`documents` collection)

**One version** of a project's brief. Old versions are kept so they can be compared later.

| Field | Type | Notes |
| --- | --- | --- |
| `projectId` | ObjectId → Project | Required |
| `organisationId` | ObjectId → Organisation | Required (copied from the project, see below) |
| `version` | Number | Required whole number ≥ 1 |
| `fileName` | String | Required, original file name (cleaned) |
| `fileType` | `'txt'` or `'pdf'` | Format the text was extracted from |
| `fileSize` | Number | Size of the uploaded file in bytes (the file itself is not stored) |
| `content` | String | Required, the extracted text, stored exactly as extracted |
| `characterCount` | Number | Length of `content`, so the history can show it without loading the text |
| `uploadedBy` | ObjectId → User | Required |
| `uploadedAt` | Date | Defaults to now |

**Versions are immutable.** Model hooks reject `save()` on an existing version and every
Mongoose update query. A change is always a new upload with the next version number. See
[DOCUMENTS.md](DOCUMENTS.md) for uploads, version numbering and concurrency.

`organisationId` is stored on the document even though the project already has it. That's
deliberate ("denormalisation"): every document query can then filter by tenant directly,
without first loading the project.

**Safety check:** when a new document is saved, a `pre('validate')` hook confirms that the
project and the uploader **belong to the same organisation as the document**. If they don't,
it rejects the save with a validation error. (Bulk `insertMany` skips this hook, so create
documents one at a time with `.create()`/`.save()`.)

### Comparison (`comparisons` collection)

The result of comparing **two versions** of one project's document (added in Step 5). It stores
**references** to the documents (`oldDocumentId` + `oldVersion`, `newDocumentId` + `newVersion`),
not their text, plus `organisationId`, `projectId`, `status` (`pending`/`completed`/`failed`),
`summary`, `changes[]`, `unchangedFields[]`, `warnings[]`, `aiModel`, `promptVersion`, token
`usage`, `attempts`, `createdBy`, `startedAt`/`completedAt`, `error` and timestamps.

Each entry in `changes[]` has its own `_id`. Its fields include the old/new values, verbatim
evidence quotes, `source` (`deterministic`/`ai`), a `verification` result, `affectedDepartments`
(Design, Marketing, Sales, Construction, Finance or Operations), `suggestedAction`, `impactBasis`
(`direct`/`inferred`), `confidence`, `uncertainty`, **`reviewStatus`** (`pending` → `approved` /
`rejected`), and `reviewedBy` / `reviewedAt` / `reviewComment` (set by the approval workflow).
Full details are in [AI_COMPARISON.md](AI_COMPARISON.md#data-model-comparisons-collection).

### ChangeReview (`changereviews` collection) and Notification (`notifications` collection)

Added by the approval workflow (Step 6):

- **ChangeReview** is the append-only **audit record** of one decision. It holds `changeId`
  (unique, so one decision per change), `reviewerId`, `organisationId`, `projectId`,
  `comparisonId`, `decision`, `comment`, `previousStatus`, `newStatus`, `decidedAt`, and a
  `snapshot` of the change.
- **Notification** is one in-app notification for one user. It is unique per (recipient, change,
  type) and always in the recipient's organisation.

See [APPROVALS.md](APPROVALS.md#data-model) for every field, index and the consistency design.

## Relationships

| From | Field | To | Meaning |
| --- | --- | --- | --- |
| User | `organisationId` | Organisation | many users → one organisation |
| Project | `organisationId` | Organisation | many projects → one organisation |
| Document | `projectId` | Project | many versions → one project |
| Document | `organisationId` | Organisation | many documents → one organisation |
| Document | `uploadedBy` | User | who uploaded this version |
| Project | `currentApprovedVersion` | Document.`version` | which version is approved |
| Comparison | `projectId`, `organisationId` | Project, Organisation | many comparisons → one project |
| Comparison | `oldDocumentId`, `newDocumentId` | Document | the two versions compared |
| Comparison | `createdBy` | User | the designer who started it |
| ChangeReview | `changeId`, `comparisonId` | Comparison.changes[n] | the decided change |
| ChangeReview | `reviewerId`, `organisationId` | User, Organisation | who decided, in which tenant |
| Notification | `recipientId`, `organisationId` | User, Organisation | who is notified (same tenant) |

These are *references* (ObjectIds), like foreign keys. MongoDB does not enforce them by itself.
Mongoose's `ref` lets us `.populate()` them, and the Document hook above checks the most
important ones.

## Indexes and uniqueness constraints

An index makes lookups on those fields fast. A **unique** index makes the database itself
refuse duplicates (error `E11000 duplicate key`), even if two requests arrive at the same moment.

| Collection | Index | Unique? | Why |
| --- | --- | --- | --- |
| organisations | `{ slug: 1 }` | ✅ | One organisation per slug |
| users | `{ email: 1 }` | ✅ | One account per email (stored lowercase, so case doesn't matter) |
| users | `{ organisationId: 1, role: 1 }` | | "All reviewers in organisation X" |
| projects | `{ organisationId: 1, name: 1 }` | ✅ | No duplicate project names *within* an organisation. Alpha and Beta may reuse a name. Also serves "all projects of organisation X" |
| documents | `{ projectId: 1, version: 1 }` | ✅ | **Each version number exists once per project** |
| documents | `{ organisationId: 1, projectId: 1, version: -1 }` | | "Versions of project P in organisation O, newest first" |
| comparisons | `{ projectId: 1, oldDocumentId: 1, newDocumentId: 1 }` | ✅ | One comparison per document pair (also blocks duplicate simultaneous AI calls) |
| comparisons | `{ organisationId: 1, projectId: 1, createdAt: -1 }` | | "Comparisons of project P in organisation O, newest first" |
| comparisons | `{ organisationId: 1, 'changes._id': 1 }` and `{ organisationId: 1, status: 1, 'changes.reviewStatus': 1 }` | | find a change by id; build the review queue |
| changereviews | `{ changeId: 1 }` | ✅ | **One decision per change**: blocks double approval, even concurrently |
| changereviews | `{ organisationId: 1, decision: 1, decidedAt: -1 }` | | Approved feed |
| notifications | `{ recipientId: 1, changeId: 1, type: 1 }` | ✅ | No duplicate notifications |
| notifications | `{ organisationId: 1, recipientId: 1, createdAt: -1 }` | | "My notifications" |

Mongoose creates missing indexes automatically when the app connects, and the seed script
explicitly waits for them (`Model.init()`). Neither ever drops an index or deletes data.
If you add a unique index to a collection that already has duplicates, index creation fails
and the error is printed. Clean up the duplicates first.

## How this supports tenant isolation later

Authentication now uses these hooks (implemented in Step 3, see the README's
"Authentication" section):

1. **Login:** the user's email finds exactly one User, which carries an `organisationId`.
   That ID goes into the JWT.
2. **Auth middleware** (next steps) reads the token and sets `req.user.organisationId`.
3. **Every query is scoped by it**, for example:
   ```js
   Project.find({ organisationId: req.user.organisationId });
   Project.findOne({ _id: req.params.id, organisationId: req.user.organisationId });
   ```
   Because the ID filter and the organisation filter appear together, a Beta user who guesses
   an Alpha project ID gets "not found" instead of Alpha's data.
4. The compound indexes all **start with `organisationId`** (or `projectId`, which belongs to
   exactly one organisation), so these tenant-scoped queries stay fast.
5. The Document hook stops a record from being attached to another tenant's project or user,
   even if a future bug passes the wrong IDs.
6. `organisationId` always comes from the logged-in user, **never from the request body**,
   so a user cannot simply claim a different organisation.

## Configuring MongoDB Atlas

1. Create a free account at https://www.mongodb.com/cloud/atlas and create a free (M0) cluster.
2. **Database Access** → *Add New Database User*. Pick a username and password, and give it
   the role *Read and write to any database*.
3. **Network Access** → *Add IP Address*. Add your current IP (or `0.0.0.0/0` for "anywhere",
   which is fine for a demo but not for production).
4. **Clusters** → *Connect* → *Drivers* → copy the connection string. It looks like:
   ```
   mongodb+srv://myuser:<db_password>@cluster0.ab1cd.mongodb.net/?retryWrites=true&w=majority
   ```
5. Put it in `server/.env` as `MONGODB_URI`:
   - Replace **every** `<...>` placeholder: password **and** cluster host.
   - Add the database name **before the `?`**: `...mongodb.net/project-change-desk?retryWrites=...`
   - If the password has special characters (`@ : / ? # %`), URL-encode them
     (for example `@` → `%40`).
6. Set `DEMO_PASSWORD` in `server/.env` (at least 8 characters).

The app refuses to start if `MONGODB_URI` is missing or still contains a `<...>` placeholder.
It gives up after 10 seconds if Atlas can't be reached, printing the reason with credentials
hidden.

Common errors:

| Message contains | Likely cause |
| --- | --- |
| `querySrv EBADNAME` / `ENOTFOUND` | Wrong or placeholder cluster host in the URI |
| `bad auth` / `Authentication failed` | Wrong database username/password (it's the *database user*, not your Atlas login) |
| `Server selection timed out` / `ECONNREFUSED` | Your IP isn't on the Network Access list, or a firewall/VPN is blocking port 27017 |

## Running the seed script

From the project root (or from `server/`):

```bash
npm run seed
```

The script:

- creates organisations **Alpha** (`alpha`) and **Beta** (`beta`),
- creates the four demo users below, all using `DEMO_PASSWORD` (bcrypt-hashed),
- creates projects **Cedar Heights** (Alpha) and **Maple Court** (Beta),
- creates **no documents**,
- prints what it created and a per-organisation summary.

| Name | Email | Role | Organisation |
| --- | --- | --- | --- |
| Alpha Designer | designer@alpha.demo | designer | Alpha |
| Alpha Reviewer | reviewer@alpha.demo | reviewer | Alpha |
| Alpha Marketing | marketing@alpha.demo | marketing | Alpha |
| Beta Reviewer | reviewer@beta.demo | reviewer | Beta |

**It is safe to run repeatedly.** Each record is looked up first (organisation by slug, user by
email, project by organisation + name) and only created if missing. A second run prints
`exists` for everything. If you change `DEMO_PASSWORD` and re-run, the demo users' passwords
are re-hashed and shown as `updated`. The script never deletes anything.

Example output of a first run:

```
MongoDB connected: ac-xxxx-shard-00-01.ab1cd.mongodb.net/project-change-desk

Seeding...
  created   organisation  alpha
  created   organisation  beta
  created   user          designer@alpha.demo
  ...
  created   project       Maple Court (beta)

Summary:
  alpha  users: 3  projects: 1  documents: 0
  beta   users: 1  projects: 1  documents: 0
```

## Verifying the seeded records

**Option 1: Atlas UI.** Open your cluster → *Browse Collections* → database
`project-change-desk`. You should see:

- `organisations`: 2 documents (alpha, beta)
- `users`: 4 documents. The `password` field starts with `$2b$10$...` (a bcrypt hash, not your password)
- `projects`: 2 documents, each with an `organisationId` matching its organisation's `_id`
- `documents`: empty after `npm run seed`. The seed creates no documents. Versions appear once
  someone uploads, or after the optional `npm run seed:documents -- --apply`.

The *Indexes* tab of each collection shows the indexes from the table above.

**Option 2: mongosh** (Atlas → *Connect* → *Shell*):

```js
use('project-change-desk');
db.organisations.find({}, { name: 1, slug: 1 });
db.users.find({}, { email: 1, role: 1, organisationId: 1 });   // password not shown
db.projects.find({}, { name: 1, organisationId: 1, currentApprovedVersion: 1 });
db.documents.countDocuments();                                  // 0 right after seeding
db.users.aggregate([
  { $lookup: { from: 'organisations', localField: 'organisationId', foreignField: '_id', as: 'org' } },
  { $project: { email: 1, role: 1, org: { $first: '$org.slug' } } },
]);
db.documents.getIndexes();                                      // includes projectId_1_version_1 unique
```

**Option 3: run the seed again.** Every line should say `exists`, and the summary should show
the same counts.
