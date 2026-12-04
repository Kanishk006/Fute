# Project Change Desk

A multi-tenant document change management platform for (fictional) real-estate organisations.
Designers upload revised project briefs, AI identifies changes between document versions,
authorised reviewers approve or reject changes, and affected departments are notified after approval.

> **Status:** foundation, database layer, authentication with role-based access control,
> document upload with version history, AI-assisted version comparison, and the approval
> workflow (reviewer decisions, audit history, approved feed, in-app notifications), department
> management with department-based notifications, and a redesigned, responsive UI. Not yet built:
> deployment. Guides: [docs/DATABASE.md](docs/DATABASE.md) (data model, Atlas setup),
> [docs/DOCUMENTS.md](docs/DOCUMENTS.md) (uploads, PDF extraction, versioning),
> [docs/AI_COMPARISON.md](docs/AI_COMPARISON.md) (OpenAI comparison, evidence checks, cost),
> [docs/APPROVALS.md](docs/APPROVALS.md) (approvals, audit, feed, notifications, consistency),
> [docs/DEPARTMENTS.md](docs/DEPARTMENTS.md) (departments, admin role, migration),
> [docs/UI.md](docs/UI.md) (design system, components, responsive behaviour, accessibility).

## Tech stack

| Layer    | Technology                                                       |
| -------- | ---------------------------------------------------------------- |
| Frontend | React 19, Vite, React Router, Axios, plain CSS, Context API       |
| Backend  | Node.js (ES modules), Express 5, dotenv, CORS, Zod (validation)   |
| Auth     | JWT bearer tokens (jsonwebtoken), bcryptjs password hashing       |
| Database | MongoDB Atlas + Mongoose                                          |
| Uploads  | Multer (in-memory), unpdf / pdf.js (PDF text extraction)          |
| AI       | OpenAI Node.js SDK (Responses API, Structured Outputs) + Zod      |
| Testing  | Node's built-in test runner, Supertest, mongodb-memory-server     |

## Project structure

```
project-change-desk/
├── package.json            # Root scripts: run client + server together
├── docs/
│   ├── DATABASE.md         # Data model, tenant isolation, Atlas setup, seeding
│   ├── DOCUMENTS.md        # Uploads, file validation, PDF extraction, versioning
│   ├── AI_COMPARISON.md    # AI comparison: hybrid design, evidence checks, retries, cost
│   ├── APPROVALS.md        # Approval workflow, audit history, feed, notifications, transactions
│   ├── DEPARTMENTS.md      # Departments, admin role, notification recipients, migration
│   └── UI.md               # Design system, components, responsive behaviour, accessibility
├── client/                 # React app (Vite)
│   ├── .env.example        # Frontend env template (VITE_API_URL)
│   ├── index.html          # HTML shell; Vite injects the React app here
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx        # Entry point: mounts <App /> inside <BrowserRouter>
│       ├── App.jsx         # Route definitions (URL -> page)
│       ├── components/
│       │   ├── ui/         # Design-system components: Button, Badge, Field, Dialog, Menu, States, Icon…
│       │   ├── layout/     # AppLayout (sidebar / mobile drawer), PublicLayout
│       │   └── *.jsx       # Feature components: ChangeCard, ComparisonPanel, VersionTable, DocumentUpload…
│       ├── pages/          # Landing, Login, Dashboard, Projects, ProjectDetail, Reviews, Approved,
│       │                   #   Notifications, Team (admin), 404
│       ├── context/        # AuthProvider/useAuth (who is logged in), ToastProvider/useToast
│       ├── hooks/          # useAsync (loading/error/reload), useNavCounts (nav badges)
│       ├── services/       # API calls (api.js = shared Axios instance, tokenStorage.js)
│       ├── utils/          # Formatting helpers (dates, versions, roles, departments)
│       └── styles/         # Plain CSS: tokens, base, components, layout, features
└── server/                 # Express API
    ├── .env.example        # Backend env template
    ├── fixtures/assessment # Fictional Cedar Heights v1/v2 documents (dev only)
    ├── tests/              # Automated API tests (npm test)
    └── src/
        ├── server.js       # Entry point: starts the HTTP server
        ├── app.js          # Express app: middleware + routes + error handling
        ├── config/         # Env, CORS, MongoDB, JWT, roles, departments, upload + OpenAI settings
        ├── routes/         # URL -> controller mapping (all under /api)
        ├── controllers/    # Request handling logic
        ├── middleware/     # authenticate, requireRole, loadProject, uploadDocument, validate, errors
        ├── models/         # Mongoose models: Organisation, User, Project, Document, Comparison,
        │                   #   ChangeReview (audit), Notification
        ├── scripts/        # seed, seedAssessmentDocuments (dev), migrateDepartments, createAdmin
        ├── services/       # Business logic (auth, project, document, textExtraction, openai,
        │                   #   fieldDiff, changeAnalysis, evidenceVerification, comparison)
        ├── validators/     # Zod request schemas
        └── utils/          # Helpers (ApiError)
```

## Prerequisites

- **Node.js 20.19+ or 22.12+** (check with `node -v`)
- npm (comes with Node.js)

## Setup

```bash
# 1. Install dependencies for root, server and client in one go
npm run install:all

# 2. Create your local environment files from the templates
#    (macOS/Linux/Git Bash)
cp server/.env.example server/.env
cp client/.env.example client/.env
#    (Windows PowerShell)
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

Then edit `server/.env` and set `MONGODB_URI` (your MongoDB Atlas connection string),
`DEMO_PASSWORD` (see [docs/DATABASE.md](docs/DATABASE.md#configuring-mongodb-atlas)) and
`JWT_SECRET` (at least 32 random characters, see the command in `.env.example`).
The other defaults work for local development as-is.
Never commit `.env` files — they are ignored by `.gitignore`.

```bash
# 3. Create the demo organisations, users and projects (safe to re-run)
npm run seed
```

## Running locally

```bash
npm run dev          # starts API (port 5000) and React app (port 5173) together
```

- Frontend: http://localhost:5173
- API health check: http://localhost:5000/api/health

You can also run each side separately: `npm run dev:server` or `npm run dev:client`.

The API restarts automatically when you edit server files (`node --watch`),
and the React app hot-reloads in the browser (Vite).

## Production

```bash
npm run build        # builds the React app into client/dist
npm start            # starts the API with plain `node` (no file watching)
```

`client/dist` is a set of static files that can be hosted on any static host
(e.g. Netlify, Vercel); set `VITE_API_URL` there to your deployed API URL,
and add the frontend URL to `CLIENT_URL` on the server.

## Environment variables

**server/.env**

| Variable      | Purpose                                                   |
| ------------- | --------------------------------------------------------- |
| `NODE_ENV`    | `development` or `production`                             |
| `PORT`        | Port the API listens on (default 5000)                    |
| `CLIENT_URL`  | Allowed frontend origin(s) for CORS, comma-separated      |
| `MONGODB_URI` | MongoDB Atlas connection string (required; the API won't start without it) |
| `DEMO_PASSWORD` | Password for the seeded demo accounts (min 8 chars, used by `npm run seed`) |
| `JWT_SECRET`  | Signs login tokens. Required, ≥ 32 random characters; the API won't start with a missing, short or example value |
| `JWT_EXPIRES_IN` | Login lifetime, e.g. `30m`, `1h` (default), `1d` |
| `MAX_UPLOAD_SIZE_MB` | Largest TXT/PDF upload in MB (default 5, max 10) |
| `OPENAI_API_KEY` | OpenAI key for AI comparison. **Server only**; the app runs without it, but comparisons return 503 |
| `OPENAI_MODEL` | Comparison model (default `gpt-5.4-mini`) |
| `OPENAI_TIMEOUT_MS`, `OPENAI_MAX_OUTPUT_TOKENS`, `OPENAI_MAX_RETRIES`, `OPENAI_REASONING_EFFORT`, `OPENAI_MAX_INPUT_CHARS` | Timeout, output cap, SDK retries, optional reasoning effort, input size guard (see [AI_COMPARISON.md](docs/AI_COMPARISON.md#environment-configuration-serverenv)) |

**client/.env**

| Variable       | Purpose                    |
| -------------- | -------------------------- |
| `VITE_API_URL` | Base URL of the Express API |

Only variables prefixed with `VITE_` reach the browser, so never put secrets in `client/.env`.

## Authentication

### Demo accounts

After `npm run seed`, open http://localhost:5173/login and sign in with one of these.
The password for all of them is the `DEMO_PASSWORD` value in your `server/.env`.

| Email | Role | Department | Organisation | Sees project |
| --- | --- | --- | --- | --- |
| designer@alpha.demo | designer | Design | Alpha | Cedar Heights |
| reviewer@alpha.demo | reviewer | Unassigned | Alpha | Cedar Heights |
| marketing@alpha.demo | marketing | Marketing | Alpha | Cedar Heights |
| admin@alpha.demo | admin (departments only) | Unassigned | Alpha | Cedar Heights |
| reviewer@beta.demo | reviewer | Unassigned | Beta | Maple Court |
| admin@beta.demo | admin (departments only) | Unassigned | Beta | Maple Court |

The admin accounts are new, separate accounts; no existing user was promoted. Existing databases
can be migrated with `npm run migrate:departments` (dry run first). See
[docs/DEPARTMENTS.md](docs/DEPARTMENTS.md).

### How login works

```
Browser                          API                                   MongoDB
  │ POST /api/auth/login          │                                       │
  │ { email, password } ────────► │ 1. Zod validates, trims + lowercases  │
  │                               │    the email                          │
  │                               │ 2. find user by email ──────────────► │
  │                               │ 3. bcrypt.compare(password, hash)     │
  │                               │ 4. sign JWT { sub: userId,            │
  │ ◄──────── { token, user } ─── │    organisationId, role }, expires    │
  │ stores token                  │                                       │
  │                               │                                       │
  │ GET /api/projects             │                                       │
  │ Authorization: Bearer <token> │ 5. authenticate: verify signature +   │
  │ ────────────────────────────► │    expiry, load user by id ─────────► │
  │                               │    req.user = DATABASE values         │
  │                               │ 6. Project.find({ organisationId:     │
  │ ◄──────── { projects } ────── │    req.user.organisationId }) ──────► │
```

- **Passwords** are compared with bcrypt and are never returned. The model hides the hash
  (`select: false`, `toJSON` strips it), and every response is built field by field.
- **Wrong email and wrong password get the same answer**: `401 Invalid email or password`.
  Unknown emails still run a bcrypt check, so response time doesn't reveal which emails exist.
- **The token** (JWT, HS256, signed with `JWT_SECRET`) contains only the user id (`sub`),
  `organisationId`, `role`, and the issue and expiry times. Changing any character breaks the signature.
- **The `authenticate` middleware** doesn't trust the token's role or organisation. It
  reloads the user from MongoDB on every request, so a deleted user is locked out immediately and a
  changed role takes effect right away. (The User model has no "active" flag yet. When one is
  added, the check belongs in `middleware/authenticate.js`.)
- **`requireRole('designer', ...)`** lets only the listed roles through. Use it after
  `authenticate`. It also throws at startup if a role name is misspelled. Document upload uses
  `requireRole('designer')`; approvals will use it next.
- **401 vs 403**: `401` means "we don't know who you are" (missing, invalid or expired token).
  `403` means "we know who you are, but your role can't do this".
- **Safe configuration**: the API refuses to start if `JWT_SECRET` is missing, shorter than
  32 characters or still the example value, or if `JWT_EXPIRES_IN` is invalid. Error responses
  never include the secret, password hashes or the database connection string.

### How organisation isolation works

1. The user's organisation is decided **only** by `req.user.organisationId`, which
   `authenticate` reads from the database.
2. Queries include it as a filter: `Project.find({ organisationId: req.user.organisationId })`.
   Another organisation's data is never loaded, so the frontend has nothing to filter.
3. An `organisationId` sent by the client in the body, query string (`?organisationId=`) or
   headers is ignored. Editing the token to change it breaks the signature and gives a `401`.

The tests prove all three points. More background is in [docs/DATABASE.md](docs/DATABASE.md#how-this-supports-tenant-isolation-later).

### Frontend

- `context/AuthProvider.jsx` holds the logged-in user. On page load it asks `GET /api/auth/me`
  who the stored token belongs to. The role and organisation shown come from the server, not
  from decoding the token.
- `services/api.js` adds `Authorization: Bearer <token>` to every request. If an
  authenticated request comes back `401` (expired, tampered, user deleted), it logs the
  user out, and the login page shows why.
- The provider also logs out automatically at the token's expiry time.
- `components/ProtectedRoute.jsx` sends logged-out users to `/login` and back to the
  page they wanted afterwards. This is a convenience only. **The server enforces access on
  every request**, so hiding a page in React is not the security boundary.

### Token storage (security trade-offs)

For this demo the token is stored in **`localStorage`** (`services/tokenStorage.js`).

- ✅ Simple, survives page reloads, and works with the bearer-token API.
- ⚠️ **Not safe from XSS.** Any JavaScript running on the page can read `localStorage`. If an
  attacker ever got a script into the app (an XSS bug, or a compromised npm package), they could
  copy the token and use it until it expires.
- Why bearer tokens are still used here: they aren't sent automatically by the browser, so
  classic CSRF attacks don't apply.

How this is limited, and what production would use:

- Keep `JWT_EXPIRES_IN` short (`1h` by default) so a stolen token stops working quickly.
- React escapes rendered text by default. Avoid `dangerouslySetInnerHTML` and add a strict
  Content-Security-Policy.
- Production option: an **`httpOnly`, `Secure`, `SameSite` cookie**, which JavaScript cannot
  read, plus CSRF protection. Or a short-lived access token kept in memory and paired with a
  refresh token in an `httpOnly` cookie.
- Not implemented yet: login rate limiting, token revocation/logout on the server (a JWT stays
  valid until it expires, unless the user is deleted), and refresh tokens.

## API

All endpoints are under `/api`. Protected endpoints need the header
`Authorization: Bearer <token>`.

| Method | Endpoint | Auth | Description |
| ------ | -------- | ---- | ----------- |
| GET    | `/api/health` | – | API health info |
| POST   | `/api/auth/login` | – | Log in, returns a JWT |
| GET    | `/api/auth/me` | ✅ | The logged-in user and their organisation |
| GET    | `/api/projects` | ✅ | Projects of the logged-in user's organisation only |
| POST   | `/api/projects/:projectId/documents` | ✅ designer | Upload a TXT/PDF as the next version (`multipart/form-data`, field `file`) |
| GET    | `/api/projects/:projectId/documents` | ✅ | Version history, newest first (no text) |
| GET    | `/api/projects/:projectId/documents/:documentId` | ✅ | One version with its extracted text |
| POST   | `/api/projects/:projectId/compare` | ✅ designer | Compare two versions with AI: body `{ "oldVersion": 1, "newVersion": 2 }` |
| GET    | `/api/projects/:projectId/comparisons` | ✅ | Past comparisons (newest first) |
| GET    | `/api/projects/:projectId/comparisons/:comparisonId` | ✅ | One comparison with all changes |
| GET    | `/api/changes/pending` | ✅ | Review queue: pending changes in your organisation |
| POST   | `/api/changes/:changeId/approve` | ✅ reviewer | Approve one change: body `{ "comment"?: string }` |
| POST   | `/api/changes/:changeId/reject` | ✅ reviewer | Reject one change: body `{ "comment": string }` (required) |
| GET    | `/api/changes/:changeId/history` | ✅ | Audit history of one change |
| GET    | `/api/changes/approved` | ✅ | Approved changes feed (approved only, your organisation) |
| GET    | `/api/notifications` | ✅ | Your in-app notifications + unread count |
| POST   | `/api/notifications/:notificationId/read` | ✅ owner | Mark one of your notifications as read |
| POST   | `/api/notifications/read-all` | ✅ | Mark all of **your** unread notifications as read |
| GET    | `/api/users` | ✅ admin | Users of your organisation with role and department |
| PATCH  | `/api/users/:userId/department` | ✅ admin | Set a user's department (`{ "department": "Finance" }` or `null`) |

Document request/response examples and every error code are in
[docs/DOCUMENTS.md](docs/DOCUMENTS.md#endpoints). Comparison examples and error codes are in
[docs/AI_COMPARISON.md](docs/AI_COMPARISON.md#api).

**POST `/api/auth/login`**

```json
// request
{ "email": "designer@alpha.demo", "password": "<DEMO_PASSWORD>" }

// 200 response
{
  "success": true,
  "token": "eyJhbGciOi...",
  "tokenType": "Bearer",
  "expiresAt": "2026-12-04T13:00:00.000Z",
  "user": {
    "id": "665f…", "name": "Alpha Designer", "email": "designer@alpha.demo", "role": "designer",
    "organisation": { "id": "665e…", "name": "Alpha", "slug": "alpha" }
  }
}
```

- `400`: invalid input, e.g. `{ "success": false, "message": "Validation failed", "details": [{ "field": "email", "message": "Please provide a valid email address" }] }`
- `401`: `{ "success": false, "message": "Invalid email or password" }`

**GET `/api/auth/me`** → `200 { "success": true, "user": { id, name, email, role, organisation } }`

**GET `/api/projects`** → `200 { "success": true, "count": 1, "projects": [{ id, name, description, organisationId, currentApprovedVersion, createdAt, updatedAt }] }`

Errors for protected endpoints: `401` with `Authentication required`, `Invalid authentication
token` or `Session expired. Please log in again` (with a `WWW-Authenticate: Bearer` header),
`403` when a role isn't allowed, and `404` for a project or document outside your organisation.
Uploads can also return `400`, `413`, `415`, `422` or `409` (see DOCUMENTS.md). Comparisons can
also return `409`, `413`, `429`, `502`, `503` or `504`, with `details: { comparisonId, code, retryable }`.

All errors use the same JSON shape: `{ "success": false, "message": "..." }`.

## Testing

```bash
npm test             # from the project root or from server/
```

The tests use Node's built-in test runner with Supertest. They start a **temporary in-memory
MongoDB** (`mongodb-memory-server`), so they never touch your Atlas data. The **first run
downloads a MongoDB binary once** (about 600 MB on Windows, cached in
`server/node_modules/.cache/mongodb-memory-server`), so it can take several minutes. After that
the suite runs in about 10–15 seconds. Don't interrupt that first download.

`server/tests/auth.test.js` covers:

- successful login (token contents, email normalisation) and incorrect password
- unknown email giving the same response as a wrong password; invalid input → 400
- missing, malformed, forged, expired and non-Bearer tokens → 401; deleted user → 401
- the role coming from the database, not the token
- Alpha users seeing only Alpha projects, and Beta users only Beta projects
- `organisationId` in the query, body or headers being ignored; a tampered token → 401
- no password hashes in any login, `/me` or `/projects` response

`server/tests/documents.test.js` covers:

- a designer uploading TXT and PDF; version numbers incrementing; earlier versions unchanged
- 6 simultaneous uploads → versions 1–6 with no duplicates
- reviewer and marketing → 403; no token → 401; Beta designer → Alpha project → 404 with nothing saved
- an `organisationId` form field being ignored
- invalid files: wrong extension, MIME mismatch, binary data, invalid UTF-8, renamed PDF/TXT,
  corrupt PDF, scanned (text-less) PDF, empty, whitespace-only, oversized, missing file,
  wrong form field (and no record created for any of them)
- history newest first with uploader and timestamp; reading one version's original text
- Beta unable to list or read Alpha documents, even through a Beta project URL
- the duplicate-version index, immutable versions, and a simulated database error
  (500, nothing saved, server still up)

`server/tests/comparison.test.js` covers AI comparison with a **fake OpenAI client** (no real
API calls, no credits):

- Cedar Heights v1 → v2 giving exactly the three expected changes with verified evidence; Apartment
  mix unchanged; the request to the model (model, strict schema, text from MongoDB, `store: false`)
- same version, old > new and non-integers → 400; extra body fields (e.g. document content) → 400
- missing version / versions from another project → 404; Beta → Alpha → 404; reviewer/marketing → 403
- invalid structured output, non-JSON, out-of-range confidence, truncated answer → 502 with no
  changes saved; timeout → 504; rate limit → 429
- retry after failure (same record, `attempts: 2`); a running comparison → 409; duplicate and
  simultaneous requests → only one AI call
- invented or contradicting AI evidence kept but flagged unverified; missing assessment flagged
- identical texts → no AI call; formatting-only changes → empty result; oversized input → 413
  before any call; MongoDB failure → 500
- the API key never appearing in responses or the database, even when OpenAI's error contains it

`server/tests/approvals.test.js` covers the approval workflow on an in-memory **replica set**
(transactions enabled, like Atlas), using mock comparisons (no OpenAI):

- reviewer approval (optional comment) and rejection (comment required; empty/blank → 400)
- designer and marketing → 403; anonymous → 401; Beta reviewer on an Alpha change id → 404
  with nothing saved; client-supplied `organisationId` / `reviewerId` / `status` → 400
- duplicate decisions → 409 with the first decision kept; approve-then-reject → 409;
  simultaneous approve + reject → exactly one wins
- the audit history (reviewer, organisation, decision, comment, transition, time) and that it
  can't be modified or deleted through the models
- the approved feed: approved changes appear, rejected/pending never do, and it is
  organisation-scoped (`?organisationId=` ignored)
- notifications: same-organisation only, affected department + comparison author, none for
  rejections, no duplicates, and only the owner can mark them read
- atomicity: a failure in the notification step rolls back everything
- malformed/unknown ids, wrong id types, bad comments and malformed JSON handled safely

`server/tests/approvals.standalone.test.js` runs on a single server **without** transactions and
checks that decisions stay unique and scoped there too, and that a half-finished decision is
repaired by the next attempt.

`server/tests/departments.test.js` covers departments:

- department in login and `/me`; invalid departments rejected
- migration defaults (designer → Design, marketing → Marketing, others unassigned); existing values
  never overwritten; idempotent
- admin can list and assign departments in their own organisation only; invalid values and extra
  fields → 400; another organisation's user → 404; non-admins → 403 (also for themselves); admins
  can't upload, compare or approve
- approval notifications for **each of the six departments**: same-organisation department members
  plus the comparison author only; multi-department changes give one notification per user; the
  approving reviewer is never notified; rejected changes notify nobody; Beta approvals never reach
  Alpha users
- mark-all-as-read only affects your own notifications

`server/tests/requireRole.test.js` unit-tests the role middleware (allowed → next, wrong role
→ 403, no user → 401, misspelled role → error at startup).

**Manual check with curl** (Git Bash, while `npm run dev` is running):

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"designer@alpha.demo","password":"<your DEMO_PASSWORD>"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0)).token")

curl -s http://localhost:5000/api/auth/me -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:5000/api/projects -H "Authorization: Bearer $TOKEN"   # only Cedar Heights
curl -s http://localhost:5000/api/projects                                     # 401
```

## Documents

1. Log in as `designer@alpha.demo` and open **Projects → Cedar Heights**.
2. Choose a `.txt` or text-based `.pdf` file and click **Upload**. A progress bar shows while it
   uploads, then the new version appears at the top of the history.
3. Click **View text** on any version to read exactly what was extracted.
4. Log in as a reviewer or marketing user: the history is visible, the upload form is not. The
   API would refuse their uploads anyway (403).

The fictional assessment briefs are in `server/fixtures/assessment/` (`cedar-heights-v1.txt`,
`cedar-heights-v2.txt`, plus `cedar-heights-v2.pdf` for a PDF test). They are **never inserted
automatically**. Upload them through the UI, or use the development-only loader:

```bash
cd server
npm run seed:documents              # dry run: shows what it would insert
npm run seed:documents -- --apply   # inserts Cedar Heights v1 and v2 if missing (idempotent)
```

See [docs/DOCUMENTS.md](docs/DOCUMENTS.md) for the upload architecture, file validation, PDF text
extraction, version numbering, organisation isolation and known limitations.

## AI comparison

1. Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`) in `server/.env`, then restart the API.
2. Log in as `designer@alpha.demo`, open **Projects → Cedar Heights** (with at least two versions),
   pick the old and new versions under **Compare versions**, and click **Compare with AI**.
3. You'll see an **AI-generated summary** and one card per change:
   - old → new values, and the **evidence quoted from each version**
   - affected departments and a suggested action
   - labels for how the change was found (*Exact text comparison* or *Suggested by AI*), whether the
     evidence was verified, and whether the impact is *Inferred by AI* or *Stated in document*
   - the AI's confidence (shown as "not proof") and any uncertainty
4. If the AI fails (timeout, rate limit…), an error with **Retry** appears. Retrying reuses the
   stored documents; nothing has to be uploaded again.
5. Everyone in the organisation can open **past comparisons**; only designers can start one.
   Decisions are made by reviewers in the **review queue** (see below).

How it works: plain code finds the factual `Label: value` changes, and OpenAI (Structured Outputs +
Zod) only assesses impact and suggests extra changes, which are checked against the original text.
Details, hallucination safeguards, retry behaviour and cost estimation are in
[docs/AI_COMPARISON.md](docs/AI_COMPARISON.md).

## Approval workflow

Reviewers approve or reject each AI-detected change. Every decision is final, recorded in an
append-only audit history, shown in the **approved feed** (approvals only), and approvals send
**in-app notifications** to affected users in the same organisation. On Atlas, all of this is
saved in one MongoDB transaction. Details: [docs/APPROVALS.md](docs/APPROVALS.md).

**Manual browser test** (after `npm run seed`, with Cedar Heights v1 and v2 uploaded and compared;
the full checklist is in [docs/UI.md](docs/UI.md) and the Step 7 report):

1. Log in as `designer@alpha.demo` and open **Reviews**: the pending changes are listed, with **no**
   Approve/Reject buttons. Open **Projects → Cedar Heights** and the comparison shows "Pending review".
2. Log out, log in as `reviewer@alpha.demo`, and open **Reviews**:
   - **Approve** *Entrance facade* (optionally with a comment) and confirm. A success message
     shows how many notifications were sent.
   - **Reject** *Clubhouse area*: confirming with an empty comment shows an error. Add a reason and confirm.
3. Open **Approved**: *Entrance facade* is listed with reviewer and time; *Clubhouse area*
   (rejected) and *Sales gallery opening* (pending) are not.
4. Log in as `marketing@alpha.demo`. **Notifications** shows an unread badge and a notification
   for *Entrance facade* (the Marketing department is affected). **Mark as read** clears it.
   There are no Approve/Reject buttons in **Reviews**.
5. Log in as `reviewer@beta.demo`: **Reviews**, **Approved** and **Notifications** show nothing
   from Alpha.

## Troubleshooting

- **`spawn cmd.exe ENOENT` on Windows when running `npm run dev`:** `C:\Windows\System32`
  is missing from your `PATH`. Add it back via *System Properties → Environment Variables → Path*,
  then reopen your terminal.
- **Port already in use:** change `PORT` in `server/.env`, or stop the other process.
  If you change the API port, update `VITE_API_URL` in `client/.env` too.
- **Dashboard says "Cannot reach the server":** make sure the API is running and
  `VITE_API_URL` is correct. Restart Vite after editing `client/.env`.
