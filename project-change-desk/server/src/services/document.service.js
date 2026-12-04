// Document versions: create the next version, list history, read one version.
// Every query filters by organisationId AND projectId, both of which come from
// the server (req.user / req.project), never from the client.
import mongoose from 'mongoose';
import { Document } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

// How many times to retry if another upload grabbed the same version number.
const MAX_VERSION_ATTEMPTS = 10;

function isDuplicateVersionError(err) {
  return err?.code === 11000 && err.keyPattern?.projectId && err.keyPattern?.version;
}

// Keep only the last path segment and drop control characters, so a name like
// "../../etc/passwd" or one with hidden characters is stored harmlessly.
function cleanFileName(name) {
  const base = String(name || '').split(/[\\/]/).pop();
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 255);
  return cleaned || 'document';
}

/**
 * Saves a new version and returns it.
 *
 * VERSION NUMBERING: next version = highest existing version + 1.
 * CONCURRENCY: if two uploads to the same project happen at once, both may
 * calculate the same number. The unique index { projectId, version } lets
 * only ONE of them be inserted. The other gets a duplicate-key error (E11000),
 * recalculates and tries again. Nothing is overwritten and numbers stay gap-free.
 * ATOMICITY: one upload = one insert of one record, so it either fully
 * exists or doesn't exist at all.
 */
export async function createDocumentVersion({ project, user, file, fileType, content }) {
  for (let attempt = 1; attempt <= MAX_VERSION_ATTEMPTS; attempt += 1) {
    const latest = await Document.findOne({ projectId: project._id, organisationId: user.organisationId })
      .sort({ version: -1 })
      .select('version')
      .lean();
    const version = (latest?.version ?? 0) + 1;

    try {
      return await Document.create({
        projectId: project._id,
        organisationId: user.organisationId, // from the database (authenticate), never the client
        version,
        fileName: cleanFileName(file.originalname),
        fileType,
        fileSize: file.size,
        content,
        characterCount: content.length,
        uploadedBy: user.id,
      });
    } catch (err) {
      if (!isDuplicateVersionError(err)) throw err; // a real error: let the error handler report it
      // Someone else just took this version number. Loop and try the next one.
    }
  }
  throw new ApiError(409, 'Too many uploads to this project at the same time. Please try again');
}

// Version history, newest first. The text itself is NOT included, to keep the
// response small; open a single version to read it.
export function listDocumentVersions(organisationId, projectId) {
  return Document.find({ organisationId, projectId })
    .sort({ version: -1 })
    .select('-content')
    .populate('uploadedBy', 'name')
    .lean();
}

// One version including its full text, or 404.
export async function getDocumentVersion(organisationId, projectId, documentId) {
  const notFound = new ApiError(404, 'Document not found');
  if (!mongoose.isValidObjectId(documentId)) throw notFound;

  const doc = await Document.findOne({ _id: documentId, organisationId, projectId })
    .populate('uploadedBy', 'name')
    .lean();
  if (!doc) throw notFound;
  return doc;
}

// The only document shape sent to the browser (no organisationId, no internal fields).
export function toPublicDocument(doc, { includeContent = false } = {}) {
  const uploader = doc.uploadedBy;
  const populated = uploader && typeof uploader === 'object' && 'name' in uploader;
  return {
    id: String(doc._id),
    projectId: String(doc.projectId),
    version: doc.version,
    fileName: doc.fileName,
    fileType: doc.fileType ?? null,
    fileSize: doc.fileSize ?? null,
    characterCount: doc.characterCount ?? doc.content?.length ?? null,
    uploadedBy: populated
      ? { id: String(uploader._id), name: uploader.name }
      : { id: uploader ? String(uploader) : null, name: 'Unknown user' },
    uploadedAt: doc.uploadedAt,
    ...(includeContent && { content: doc.content }),
  };
}
