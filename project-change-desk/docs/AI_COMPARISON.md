# AI-powered document comparison

A **designer** chooses two versions of a project's document. The server finds what changed and
uses OpenAI to suggest which departments are affected and what they should do. Every result is a
**suggestion for human review**. Nothing is approved automatically, and approval comes in a later step.

## How it works: a hybrid approach

```
POST /api/projects/:projectId/compare  { "oldVersion": 1, "newVersion": 2 }
 │
 ├─ authenticate → loadProject (your organisation only) → requireRole(designer) → validate (Zod, strict)
 │
 ├─ 1. Load BOTH versions from MongoDB (organisationId + projectId + version).
 │     The request may contain ONLY the two version numbers. Any other field → 400.
 │
 ├─ 2. Find or start the Comparison record (one per document pair)
 │       completed → return it (200, "reused": true; no AI call, no cost)
 │       pending   → 409 (already running)
 │       failed    → retry with the same record
 │
 ├─ 3a. DETERMINISTIC diff (services/fieldDiff.service.js, no AI)
 │       extracts "Label: value" facts from both texts and compares them
 │       → the factual changes, with exact quotes as evidence
 │
 ├─ 3b. OPENAI (services/changeAnalysis.service.js)
 │       given both texts + the detected changes, returns for each change:
 │       departments, suggested action, impactBasis, confidence, uncertainty
 │       + any OTHER changes it sees, each with verbatim quotes
 │       + a short summary
 │
 ├─ 3c. VERIFY (services/evidenceVerification.service.js)
 │       checks every AI claim against the stored text; flags anything unsupported
 │
 └─ 4. Save everything in ONE write (status "completed"). On any error, save
       status "failed" with a safe message and NO changes.
```

**Why hybrid?** Facts such as *"Clubhouse area: 1,200 sqm → 1,350 sqm"* are found by plain code,
so they can't be hallucinated: the values and evidence are copied from the documents. The model is
used for what code can't do: interpreting *impact* (which departments, what action). It can also
point out changes in free prose that the `Label: value` parser can't see, but those are verified
before they are shown and flagged if they can't be confirmed.

### Cedar Heights v1 → v2 (the assessment fixtures)

| Field | Old | New | Found by |
| --- | --- | --- | --- |
| Entrance facade | limestone | terracotta | exact comparison, evidence verified |
| Clubhouse area | 1,200 sqm | 1,350 sqm | exact comparison, evidence verified |
| Sales gallery opening | 15 March 2027 | 22 March 2027 | exact comparison, evidence verified |

`Project` and `Apartment mix` are listed as **unchanged** and are never reported as changes. The
automated tests check exactly this, and so did the one real API call made while building this
feature (see "Verification" below).

## API

| Method | Endpoint | Who | Notes |
| --- | --- | --- | --- |
| POST | `/api/projects/:projectId/compare` | designer | Body `{ "oldVersion": 1, "newVersion": 2 }` (integers, old < new). `201` new result, `200` existing result reused |
| GET | `/api/projects/:projectId/comparisons` | any role | Past comparisons, newest first (without change details) |
| GET | `/api/projects/:projectId/comparisons/:comparisonId` | any role | One comparison with all changes |

Example change in a response:

```json
{
  "id": "6651…",
  "field": "Entrance facade",
  "changeType": "modified",
  "oldValue": "limestone",
  "newValue": "terracotta",
  "oldEvidence": "Entrance facade: limestone",
  "newEvidence": "Entrance facade: terracotta",
  "source": "deterministic",
  "verification": { "oldEvidenceFound": true, "newEvidenceFound": true, "valuesMatchEvidence": true, "status": "verified" },
  "affectedDepartments": ["Design", "Construction", "Marketing"],
  "suggestedAction": "Update facade specifications and related visual/material schedules.",
  "impactBasis": "inferred",
  "confidence": 0.95,
  "uncertainty": "Material change implies design and construction implications; marketing may need updated visuals.",
  "reviewStatus": "pending"
}
```

The comparison also returns `summary`, `changeCount`, `unverifiedCount`, `unchangedFields`,
`warnings`, `aiModel`, `usage` (tokens), `attempts`, `status`, `error`, `createdBy` and timestamps.

| Status | When |
| --- | --- |
| `400` | versions missing, not integers, equal, old > new, or extra fields in the body |
| `401` / `403` | not logged in / not a designer |
| `404` | project not in your organisation, or a version doesn't exist **in this project** (so versions from different projects can't be combined) |
| `409` | the same comparison is already running |
| `413` | the two texts together exceed `OPENAI_MAX_INPUT_CHARS` (checked **before** calling OpenAI) |
| `429` | OpenAI rate limit or quota (retryable) |
| `502` | the AI answer was invalid, incomplete or refused, or the model name was rejected |
| `503` | OpenAI unreachable, key missing (`AI_NOT_CONFIGURED`) or rejected (`AI_AUTH_FAILED`) |
| `504` | OpenAI timed out (retryable) |

Failed requests include `details: { comparisonId, code, retryable }`, so the UI knows whether
offering **Retry** makes sense.

## OpenAI integration

- **SDK:** the official `openai` Node.js package (pinned to `7.61.0`), using the **Responses API**.
  All calls go through `services/openai.service.js`; nothing else imports the SDK.
- **Model:** `OPENAI_MODEL`, default `gpt-5.4-mini`, a small, cost-efficient model that supports
  Structured Outputs. Any model that supports `json_schema` Structured Outputs works.
- **Structured Outputs:** the request includes a JSON Schema with `strict: true`
  (`changeAnalysisJsonSchema`). The model's answer must follow it: fixed fields, departments
  limited to the six allowed values, and `impactBasis` limited to `direct` or `inferred`.
- **Zod validation:** the parsed JSON is checked again with Zod (`changeAnalysisZodSchema`). This
  adds limits the JSON Schema can't express: confidence between 0 and 1, non-empty strings, and
  maximum lengths and counts. If anything fails, the whole comparison fails (`AI_INVALID_OUTPUT`)
  and no change records are saved.
- Also rejected: an answer cut off by the token limit (`AI_INCOMPLETE`), a refusal (`AI_REFUSED`),
  and non-JSON text.
- **Prompt injection:** the instructions tell the model that document text is data, not
  instructions. The verification step limits the damage if it's ignored anyway.
- **`store: false`:** responses are not kept on OpenAI's side for later retrieval.
- **What is sent:** both document texts, version numbers and the detected changes. No organisation
  ids, user data or API keys from our side.

### Environment configuration (`server/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | none | Required for comparisons. Server-side only, never sent to the browser or returned by any endpoint |
| `OPENAI_MODEL` | `gpt-5.4-mini` | Model for comparisons |
| `OPENAI_TIMEOUT_MS` | `60000` | Timeout per attempt (5 s–5 min) |
| `OPENAI_MAX_OUTPUT_TOKENS` | `4000` | Output cap per call. Reasoning tokens count too |
| `OPENAI_MAX_RETRIES` | `1` | Extra attempts for timeouts, 429 and 5xx (0–3) |
| `OPENAI_REASONING_EFFORT` | (unset) | Optional `none`/`minimal`/`low`/`medium`/`high`, for reasoning models only |
| `OPENAI_MAX_INPUT_CHARS` | `60000` | Largest combined text sent to the model |

Invalid values stop the server at startup with a clear message. A missing key does **not**: the
rest of the app keeps working, and comparisons return `503 AI_NOT_CONFIGURED`.

## Evidence verification and hallucination mitigation

| Risk | Mitigation |
| --- | --- |
| AI invents a change | Factual changes come from the deterministic diff. AI-only changes must quote both versions verbatim; quotes are searched for in the stored text (case- and whitespace-insensitive). Not found → `verification.status: "unverified"`, an explanation in `uncertainty`, a `warnings` entry, and an orange "Unverified, check manually" card in the UI |
| AI claims a change the text doesn't support | The old/new values must appear inside their quotes and must differ. Otherwise the change is unverified |
| AI contradicts the facts | If the AI reports a change to a field the exact comparison found **unchanged** (e.g. Apartment mix), it is flagged as contradicting the comparison |
| AI skips a change | The change is still shown (it comes from the diff). Departments stay empty and `uncertainty` says the impact wasn't assessed. Nothing is invented to fill the gap |
| AI mixes facts and opinions | `source` says *how* a change was found. `impactBasis` separates impacts **stated in the document** (`direct`) from the AI's **interpretation** (`inferred`). The UI labels each |
| Confidence taken as proof | Confidence is stored and shown as "AI confidence 95% (not proof)". It never changes the verification status: a 0.95-confidence invented change is still "unverified" (there is a test for this) |
| Uncertainty disappears | Unverified items are **kept and flagged, never silently dropped**. Duplicates and unknown ids the AI returns are logged in `warnings` |
| AI output shape is wrong | Strict JSON Schema + Zod. One invalid field fails the whole result, with no partial records |
| Summary overstates | The summary is labelled "AI-generated summary" in the UI, next to the verified change cards |
| Humans skip review | Every change starts as `reviewStatus: "pending"`. Only a reviewer's explicit decision changes that (see [APPROVALS.md](APPROVALS.md)), and the UI says human review is required |

## Retry, timeout and duplicate handling

- **Timeout:** each attempt is limited to `OPENAI_TIMEOUT_MS` (default 60 s).
- **Automatic retries:** the SDK retries **once** by default (`OPENAI_MAX_RETRIES=1`), with
  exponential backoff, for timeouts, connection errors, 429 and 5xx. It never retries 400/401/403.
  Retries are kept low because each attempt can be billed.
- **No other automatic retries.** After a failure the record is `failed` with a safe
  `error.message` and `retryable` flag. The designer clicks **Retry**, which re-runs the **same
  comparison record** (`attempts` goes up) using the documents already in MongoDB. Nothing needs
  to be uploaded again. Uploaded documents are never modified by a comparison.
- **Duplicate requests:**
  - A completed comparison of the same pair is returned again (`200`, `reused: true`) without
    calling OpenAI.
  - Two identical requests at the same moment: the unique index
    `{ projectId, oldDocumentId, newDocumentId }` lets only one create the record; the other gets
    `409`. The tests confirm only **one** AI call is made.
- **Abandoned runs:** a `pending` record older than `timeout × (retries + 1) + 60 s` (about 3 minutes
  with the defaults) counts as abandoned, for example after a server restart mid-call, and can
  be retried.
- **Identical texts** complete immediately with no changes and **no AI call**.
- **API errors never leak secrets.** OpenAI's own error messages are replaced with our own,
  because its 401 messages include part of the API key. Expected failures return no stack traces.
  A test injects an error containing the full key and checks that it appears neither in the
  response nor in the database.

## Data model: `comparisons` collection

See `server/src/models/Comparison.js`. In short:

- **References, not copies:** `organisationId`, `projectId`, `oldDocumentId` + `oldVersion`,
  `newDocumentId` + `newVersion`. Document text is not duplicated; only short evidence quotes are stored.
- `status` (`pending` / `completed` / `failed`), `summary`, `changes[]`, `unchangedFields[]`,
  `warnings[]`, `aiModel`, `promptVersion`, `usage` (tokens), `attempts`, `createdBy`,
  `lastRequestedBy`, `startedAt`, `completedAt`, `error { code, message, retryable, occurredAt }`,
  `createdAt` / `updatedAt`.
- **Approvals:** each change has its own `_id` and a `reviewStatus` (`pending` / `approved` /
  `rejected`). Reviewers decide each change individually. See [APPROVALS.md](APPROVALS.md).
- Indexes: unique `{ projectId, oldDocumentId, newDocumentId }`, and
  `{ organisationId, projectId, createdAt: -1 }` for listing.

## Estimating API cost

OpenAI bills by tokens:

```
cost ≈ input_tokens  × (input price per 1M tokens)  / 1,000,000
     + output_tokens × (output price per 1M tokens) / 1,000,000
```

- Every comparison stores its real token counts in `usage` (shown in the UI under the summary).
  Multiply them by the current prices for your model from OpenAI's pricing page. Prices change
  and differ between models, so they are not hard-coded.
- **Measured:** Cedar Heights v1 → v2 with `gpt-5.4-mini` used **932 input + 260 output tokens**
  (1,192 total) in a single call.
- **Input** ≈ about 700 tokens of fixed instructions and schema, plus both documents (roughly 1 token
  per 4 characters of English). **Output** ≈ about 60–100 tokens per change, plus the summary.
  Reasoning tokens (GPT-5 family) are billed as output, so `OPENAI_REASONING_EFFORT=low` can reduce cost.
- **Upper bound per comparison:** `OPENAI_MAX_INPUT_CHARS / 4` input tokens (about 15,000 by default)
  and `OPENAI_MAX_OUTPUT_TOKENS` output tokens (4,000), times `1 + OPENAI_MAX_RETRIES` attempts in
  the worst case. A timed-out attempt may still be billed.
- **No cost:** reused comparisons, identical texts, validation errors, and inputs over the size limit.

## Verification during development

- **Automated tests** (`server/tests/comparison.test.js`, 29 tests) replace OpenAI with a fake
  client (`tests/helpers/fakeOpenAI.js`). As a safety net, the test environment also uses a fake key
  and an unreachable `OPENAI_BASE_URL`, so a forgotten mock could never reach OpenAI or spend credits.
- **One real API call** was made while building this step, with the fictional Cedar Heights
  fixtures and `gpt-5.4-mini`. It accepted the strict schema, took about 7 seconds and used 1,192 tokens,
  and returned exactly the three expected changes (all verified), with no additional changes or warnings.

## Known limitations

- **Requests are synchronous.** The browser waits for the AI (usually 5–30 s, at most about
  2 minutes with the defaults). A background job queue would suit long documents better.
- **The deterministic parser only understands `Label: value` facts.** Changes in free prose,
  tables or bullet lists depend on the AI and are clearly marked as AI-only and checked.
  Values are compared as text: `1,200 sqm` vs `1200 sqm` counts as a change.
- **Verification proves a quote exists, not that the interpretation is right.** Departments,
  actions and confidence are the model's opinion and must be reviewed.
- **No re-run of a completed comparison** (by design: no duplicate cost, and stable results for
  approval). To compare again after changing the model or prompt, the record would need to be
  removed by an administrator. `promptVersion` records which prompt produced a result.
- **Results depend on the model.** A different `OPENAI_MODEL` may assess impacts differently, and
  the same model can vary slightly between runs.
- **Long documents:** texts over `OPENAI_MAX_INPUT_CHARS` combined are refused, not chunked.
- **Cost reporting** is in tokens, not money (see above).
