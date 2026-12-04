# Document upload and version management

Designers upload a project's brief as a **TXT** or **text-based PDF** file. The server pulls out
the text and saves it as the next **version** of that project's document. Everyone in the same
organisation can browse the version history and read the text of any version. AI comparison and
approval come in later steps.

## Endpoints

All three need `Authorization: Bearer <token>`. `:projectId` must belong to the logged-in user's
organisation, otherwise the answer is `404 Project not found`.

| Method | Endpoint | Who | Result |
| --- | --- | --- | --- |
| POST | `/api/projects/:projectId/documents` | **designer** | Upload a new version (`multipart/form-data`, field **`file`**) → `201` |
| GET | `/api/projects/:projectId/documents` | any role | Version history, newest first, **without** the text |
| GET | `/api/projects/:projectId/documents/:documentId` | any role | One version **with** its extracted text |

Example upload with curl (Git Bash):

```bash
curl -X POST http://localhost:5000/api/projects/<projectId>/documents \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@server/fixtures/assessment/cedar-heights-v1.txt"
```

`201` response (metadata only: no text, no organisation id):

```json
{
  "success": true,
  "document": {
    "id": "6650…", "projectId": "664f…", "version": 1,
    "fileName": "cedar-heights-v1.txt", "fileType": "txt", "fileSize": 156, "characterCount": 156,
    "uploadedBy": { "id": "664e…", "name": "Alpha Designer" },
    "uploadedAt": "2026-12-04T11:30:00.000Z"
  }
}
```

The history response is `{ success, project: { id, name }, count, documents: [ …same shape… ] }`.
A single version adds `"content": "…extracted text…"`.

## Upload architecture

A request passes through these steps in order. Any step can stop it, and **nothing is saved
unless every step succeeds**.

```
POST /api/projects/:projectId/documents
 │
 ├─ authenticate         routes/project.routes.js   valid token? load user from DB → req.user      (401)
 ├─ loadProject          middleware/loadProject.js  project with this id AND req.user's organisation (404)
 ├─ requireRole(designer) middleware/requireRole.js  only designers may upload                        (403)
 ├─ uploadDocument       middleware/uploadDocument.js  Multer: one file, in memory, size limit       (400/413/415)
 └─ uploadDocumentVersion controllers/document.controller.js
      ├─ extractDocumentText  services/textExtraction.service.js  check type + content, get text   (400/415/422)
      └─ createDocumentVersion services/document.service.js       next version number, one insert  (409/500)
```

Design choices:

- **The role and project are checked before the file is read.** A reviewer's upload, or one
  aimed at another organisation's project, is refused before the server processes the file.
- **Memory storage.** Multer keeps the file in RAM (`req.file.buffer`) and nothing is written to
  disk, so a failed or aborted upload leaves no partial files. Only the **extracted text** and a
  little metadata are stored, not the original file.
- **One upload = one `insert`** of one MongoDB document. The record either exists completely or
  not at all; there is no multi-step write that could leave things half-done.

## File validation

The filename and the browser's MIME type are easy to fake, so the server also checks the
**bytes**.

| Check | Where | Rejected with |
| --- | --- | --- |
| No file / wrong form field | Multer + extraction service | `400` |
| Extension isn't `.txt` or `.pdf` | Multer `fileFilter` (before reading the body) | `415` |
| MIME type contradicts the extension (e.g. `.txt` sent as `image/png`); generic `application/octet-stream` is allowed | extraction service | `415` |
| Larger than `MAX_UPLOAD_SIZE_MB` (default 5, max 10) | Multer `limits` (stops reading at the limit) | `413` |
| Empty file (0 bytes) | extraction service | `400` |
| `.pdf` without the `%PDF-` signature in the first 1 KB | extraction service | `400` |
| `.txt` that is actually a PDF | extraction service | `400` |
| `.txt` that isn't valid UTF-8 (or UTF-16 with a byte-order mark) | strict `TextDecoder` | `400` |
| `.txt` containing binary control characters (e.g. NUL bytes: images, executables) | extraction service | `400` |
| Text that is only whitespace | extraction service | `400` |
| PDF that pdf.js can't open (damaged, password-protected) or takes over 15 s | extraction service | `422` |
| PDF with fewer than 3 letters/digits of text (scanned, image-only) | extraction service | `422` |

Status codes: `400` means a bad request or bad file, `413` means too large, `415` means an
unsupported type, and `422` means a valid PDF whose text can't be used. Every error uses the usual
`{ "success": false, "message": "…" }` shape. The filename is reduced to its last path segment,
with control characters removed and a 255-character cap, before being stored.

## PDF text extraction

PDFs are read with **[unpdf](https://github.com/unjs/unpdf)** (pinned to `2.2.1`). It is a small
wrapper around Mozilla's **pdf.js**, the engine Firefox uses to display PDFs. It is pure
JavaScript, so there are no native builds on Windows.

- pdf.js runs with `isEvalSupported: false`, so a crafted PDF can't make it evaluate code.
  Warnings are silenced (`verbosity: 0`).
- The text of all pages is joined (`mergePages: true`).
- **Only text that is really in the PDF can be extracted.** A scanned page is a picture of text,
  so it yields nothing and is rejected with a clear message. OCR is out of scope.
- The extracted text can differ slightly in layout from what you see (line breaks, spacing),
  because PDFs store positioned text fragments, not paragraphs.

TXT files are decoded as UTF-8; UTF-16 is accepted only when the file starts with a byte-order
mark. A UTF-8 byte-order mark is removed. Otherwise the text is **stored exactly as extracted**:
it is not trimmed or reformatted, so later comparisons see the original.

## Version numbering

- Versions are numbered **per project**, starting at 1: next version = highest existing + 1.
- The unique index `{ projectId: 1, version: 1 }` on the `documents` collection makes it
  **impossible to store the same version number twice** for a project.
- **Concurrent uploads:** two uploads at the same moment may both calculate, say, version 4.
  MongoDB accepts the first insert and rejects the second with a duplicate-key error (`E11000`).
  The service sees that specific error, recalculates (now 5), and tries again, up to 10 times
  before answering `409`. Result: no overwrites, no duplicates and no gaps. The tests fire 6
  uploads at once and expect versions 1–6.
- **Versions are immutable.** The Document model refuses `save()` on an existing version and
  every Mongoose update (`updateOne`, `findOneAndUpdate`, `replaceOne`, …). A change always means
  uploading a new version. (Raw MongoDB driver calls and `bulkWrite` bypass Mongoose middleware;
  the app never uses them for documents.)
- `Project.currentApprovedVersion` isn't touched by uploads. The approval step will set it.

## Organisation isolation

- `organisationId` for the new record comes from `req.user` (loaded from the database by
  `authenticate`), **never from the request**. An `organisationId` sent as a form field is ignored.
- `loadProject` looks the project up with `{ _id: projectId, organisationId: req.user.organisationId }`.
  Changing the id in the URL to another organisation's project gives **404** (not 403), the same
  as a project that doesn't exist, so it doesn't even reveal that the project exists.
- History and single-version queries filter on `organisationId` **and** `projectId` **and** (for
  one version) `_id`. An Alpha document id requested through a Beta project URL is also `404`.
- The Document model's own check (from Step 2) still verifies that the project and uploader
  belong to the document's organisation before every insert.

## Assessment fixtures (development only)

The fictional assessment documents live in `server/fixtures/assessment/`:

| File | Content |
| --- | --- |
| `cedar-heights-v1.txt` | Cedar Heights v1: limestone facade, 1,200 sqm clubhouse, sales gallery opens 15 March 2027 |
| `cedar-heights-v2.txt` | Cedar Heights v2: terracotta facade, 1,350 sqm clubhouse, sales gallery opens 22 March 2027 |
| `cedar-heights-v2.pdf` | Version 2 as a text-based PDF, for trying a PDF upload by hand |

There are **no Beta documents**, and none are invented.

They are **not inserted automatically**. There are two ways to use them:

1. **Through the app (recommended for a demo):** log in as `designer@alpha.demo`, open
   *Projects → Cedar Heights*, and upload `cedar-heights-v1.txt`, then `cedar-heights-v2.txt`.
2. **With the fixture loader:**
   ```bash
   cd server
   npm run seed:documents              # dry run: shows what it WOULD do, writes nothing
   npm run seed:documents -- --apply   # inserts the missing versions
   ```
   It refuses to run with `NODE_ENV=production`. It uses the same validation and versioning code
   as the API, and is idempotent: versions that already match are reported as `exists`. It only
   adds fixture *N* as version *N*. If Cedar Heights already has *other* documents (for example
   your own test uploads), it stops without writing rather than mixing them. It never deletes
   anything. Run `npm run seed` first.

## Known limitations

- **No OCR:** scanned or image-only PDFs are rejected.
- **Original files aren't kept**, only their extracted text. You can't download the original PDF.
- **PDF layout:** text order and line breaks follow how the PDF stores text and may differ from
  the visual layout (multi-column pages, tables).
- **Text encodings:** UTF-8, and UTF-16 with a byte-order mark. Legacy encodings such as
  Windows-1252 are usually rejected when they contain accented or other non-ASCII characters. Save as UTF-8 instead.
- **Size:** at most 10 MB per file (MongoDB documents are limited to 16 MB). Files are held in
  memory while being processed, so many large simultaneous uploads use a lot of RAM.
- **PDF timeout:** the 15-second limit stops the request from waiting, but pdf.js can't be
  interrupted mid-parse, so a pathological PDF may keep using CPU for a while in the background.
- **No virus scanning**, and no deleting or renaming of versions. Deletion is deliberately not
  part of the API.
- **Client-side checks** (extension, empty file) are for convenience only; the size limit is
  reported by the server.
