// Turns an uploaded file (bytes in memory) into plain text, or throws an
// ApiError explaining why it can't. Nothing is saved here. If this throws,
// no database record is ever created.
//
// We never trust only the filename or the browser-provided MIME type:
//   1. the extension says what the user CLAIMS the file is (.txt / .pdf)
//   2. the MIME type must not contradict it
//   3. the BYTES must match: PDFs start with "%PDF-", text must decode cleanly
import path from 'node:path';
import { extractText as extractPdfText, getDocumentProxy } from 'unpdf';
import {
  FILE_TYPES,
  GENERIC_MIME_TYPES,
  MIN_MEANINGFUL_CHARACTERS,
  PDF_EXTRACTION_TIMEOUT_MS,
} from '../config/upload.js';
import { ApiError } from '../utils/ApiError.js';

const SUPPORTED_LIST = 'TXT or PDF';

// ---------- File type detection ----------

export function fileTypeFromName(fileName) {
  const ext = path.extname(fileName || '').toLowerCase();
  return Object.keys(FILE_TYPES).find((type) => FILE_TYPES[type].extension === ext) ?? null;
}

function hasPdfSignature(buffer) {
  // The PDF spec allows a little junk before the header, so look in the first 1 KB.
  return buffer.subarray(0, 1024).includes('%PDF-');
}

function detectFileType(file) {
  const type = fileTypeFromName(file.originalname);
  if (!type) {
    throw new ApiError(415, `Unsupported file type. Please upload a ${SUPPORTED_LIST} file`);
  }

  const mime = (file.mimetype || '').toLowerCase();
  if (!GENERIC_MIME_TYPES.includes(mime) && !FILE_TYPES[type].mimeTypes.includes(mime)) {
    throw new ApiError(415, `File type "${mime}" does not match a ${FILE_TYPES[type].extension} file`);
  }

  const looksLikePdf = hasPdfSignature(file.buffer);
  if (type === 'pdf' && !looksLikePdf) {
    throw new ApiError(400, 'This file is not a valid PDF (the PDF header is missing)');
  }
  if (type === 'txt' && looksLikePdf) {
    throw new ApiError(400, 'This file is a PDF renamed to .txt. Please upload it as .pdf');
  }
  return type;
}

// ---------- TXT ----------

// Decodes bytes to a string. UTF-8 is expected. UTF-16 is accepted when the
// file starts with a byte-order mark (Windows Notepad can save that way).
function decodeText(buffer) {
  let encoding = 'utf-8';
  if (buffer[0] === 0xff && buffer[1] === 0xfe) encoding = 'utf-16le';
  else if (buffer[0] === 0xfe && buffer[1] === 0xff) encoding = 'utf-16be';

  try {
    // fatal: true -> throw on invalid bytes instead of inserting "�" characters.
    // TextDecoder also drops the byte-order mark for us.
    return new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch {
    throw new ApiError(400, 'Text file could not be read. Please save it as UTF-8 text');
  }
}

// Control characters (other than tab, newline, carriage return, form feed) mean binary data.
const BINARY_CHARACTERS = /[\u0000-\u0008\u000B\u000E-\u001F\u007F]/;

function extractFromTxt(buffer) {
  const text = decodeText(buffer);
  if (BINARY_CHARACTERS.test(text)) {
    throw new ApiError(400, 'This file contains binary data, not plain text');
  }
  return text;
}

// ---------- PDF ----------

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('PDF_TIMEOUT')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function extractFromPdf(buffer) {
  let pdf;
  try {
    pdf = await withTimeout(
      getDocumentProxy(new Uint8Array(buffer), {
        isEvalSupported: false, // never let a PDF make pdf.js evaluate code
        verbosity: 0, // silence pdf.js warnings in the server log
      }),
      PDF_EXTRACTION_TIMEOUT_MS,
    );
    const { text } = await withTimeout(
      extractPdfText(pdf, { mergePages: true }),
      PDF_EXTRACTION_TIMEOUT_MS,
    );
    return text;
  } catch (err) {
    if (err.name === 'PasswordException') {
      throw new ApiError(422, 'Password-protected PDFs are not supported');
    }
    if (err.message === 'PDF_TIMEOUT') {
      throw new ApiError(422, 'This PDF took too long to read. Try a smaller or simpler file');
    }
    throw new ApiError(422, 'Could not read text from this PDF. The file may be damaged');
  } finally {
    // Free pdf.js memory. Cleanup problems must never hide the real result.
    await Promise.resolve(pdf?.loadingTask?.destroy()).catch(() => {});
  }
}

// ---------- Public function ----------

/**
 * @param {{ originalname: string, mimetype: string, buffer: Buffer, size: number }} file  (from Multer)
 * @returns {Promise<{ fileType: 'txt'|'pdf', content: string }>}
 */
export async function extractDocumentText(file) {
  if (!file || !file.buffer) {
    throw new ApiError(400, 'No file uploaded. Attach a TXT or PDF file in the "file" field');
  }
  if (file.size === 0 || file.buffer.length === 0) {
    throw new ApiError(400, 'The uploaded file is empty');
  }

  const fileType = detectFileType(file);
  const content = fileType === 'pdf' ? await extractFromPdf(file.buffer) : extractFromTxt(file.buffer);

  // The content is stored exactly as extracted. trim() is only used for checking.
  if (content.trim().length === 0) {
    throw new ApiError(
      fileType === 'pdf' ? 422 : 400,
      fileType === 'pdf'
        ? 'No text found in this PDF. Scanned or image-only PDFs are not supported'
        : 'The document is empty',
    );
  }
  if (fileType === 'pdf') {
    const meaningful = content.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
    if (meaningful < MIN_MEANINGFUL_CHARACTERS) {
      throw new ApiError(422, 'No readable text found in this PDF. Scanned or image-only PDFs are not supported');
    }
  }

  return { fileType, content };
}
