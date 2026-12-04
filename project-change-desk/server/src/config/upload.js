// Upload rules in one place: which file types are allowed and how big they may be.
import { env } from './env.js';

// Extracted text is stored inside a MongoDB document, which can be at most
// 16 MB, so uploads are capped well below that.
const HARD_LIMIT_MB = 10;

if (!(env.maxUploadSizeMb > 0 && env.maxUploadSizeMb <= HARD_LIMIT_MB)) {
  throw new Error(`MAX_UPLOAD_SIZE_MB must be a number between 0 and ${HARD_LIMIT_MB}`);
}

export const MAX_UPLOAD_SIZE_MB = env.maxUploadSizeMb;
export const MAX_UPLOAD_BYTES = Math.floor(env.maxUploadSizeMb * 1024 * 1024);

// The form field that must carry the file:  FormData.append('file', file)
export const UPLOAD_FIELD_NAME = 'file';

// Allowed types. `mimeTypes` are what browsers usually send. They are only a
// sanity check: the real decision is made by looking at the file's bytes.
export const FILE_TYPES = {
  txt: { extension: '.txt', mimeTypes: ['text/plain'] },
  pdf: { extension: '.pdf', mimeTypes: ['application/pdf', 'application/x-pdf'] },
};

// Some browsers/OSes send a generic type for any file; we accept these and rely on content checks.
export const GENERIC_MIME_TYPES = ['application/octet-stream', ''];

// A PDF must yield at least this many letters/digits to count as "meaningful"
// text. Scanned (image-only) PDFs yield none.
export const MIN_MEANINGFUL_CHARACTERS = 3;

// Give up on PDFs that take too long to parse (e.g. huge or malformed files).
export const PDF_EXTRACTION_TIMEOUT_MS = 15_000;
