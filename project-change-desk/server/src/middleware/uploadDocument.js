// Multer middleware that receives ONE file from a multipart/form-data request.
//
// - memoryStorage: the file is kept in RAM (req.file.buffer) and never written
//   to disk, so a failed upload leaves no partial files behind.
// - limits: Multer stops reading as soon as the size limit is passed.
// - fileFilter: rejects obviously unsupported extensions before the body is read.
//   The real content checks happen in services/textExtraction.service.js.
import multer from 'multer';
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_SIZE_MB,
  UPLOAD_FIELD_NAME,
} from '../config/upload.js';
import { fileTypeFromName } from '../services/textExtraction.service.js';
import { ApiError } from '../utils/ApiError.js';

const multerUpload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8', // decode non-English filenames correctly
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 5,
    parts: 6,
  },
  fileFilter(req, file, cb) {
    if (!fileTypeFromName(file.originalname)) {
      return cb(new ApiError(415, 'Unsupported file type. Please upload a TXT or PDF file'));
    }
    return cb(null, true);
  },
}).single(UPLOAD_FIELD_NAME);

// Translate Multer's error codes into clear HTTP errors.
function toApiError(err) {
  if (err instanceof ApiError) return err;
  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case 'LIMIT_FILE_SIZE':
        return new ApiError(413, `File is too large. The maximum size is ${MAX_UPLOAD_SIZE_MB} MB`);
      case 'LIMIT_FILE_COUNT':
        return new ApiError(400, 'Upload one file at a time');
      case 'LIMIT_UNEXPECTED_FILE':
        return new ApiError(400, `Send the file in the "${UPLOAD_FIELD_NAME}" form field`);
      default:
        return new ApiError(400, `Invalid upload: ${err.message}`);
    }
  }
  // Malformed multipart body, client disconnected mid-upload, etc.
  return new ApiError(400, 'The upload could not be read. Please try again');
}

export function uploadDocument(req, res, next) {
  multerUpload(req, res, (err) => next(err ? toApiError(err) : undefined));
}
