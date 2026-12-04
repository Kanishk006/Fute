// Document endpoints. When these run, the middleware chain has already:
//   authenticate -> req.user     (trusted user from the database)
//   loadProject  -> req.project  (project inside req.user's organisation, or 404)
//   requireRole + uploadDocument (upload only) -> designer check, req.file
import { extractDocumentText } from '../services/textExtraction.service.js';
import {
  createDocumentVersion,
  listDocumentVersions,
  getDocumentVersion,
  toPublicDocument,
} from '../services/document.service.js';

// POST /api/projects/:projectId/documents   (multipart/form-data, field "file")
export async function uploadDocumentVersion(req, res) {
  // 1. Validate the file and get its text. Throws 400/413/415/422 BEFORE anything is saved.
  const { fileType, content } = await extractDocumentText(req.file);

  // 2. Save it as the next version.
  const doc = await createDocumentVersion({
    project: req.project,
    user: req.user,
    file: req.file,
    fileType,
    content,
  });

  // 3. Return metadata only (the client already has the file).
  const created = toPublicDocument({
    ...doc.toObject(),
    uploadedBy: { _id: req.user.id, name: req.user.name },
  });
  res.status(201).json({ success: true, document: created });
}

// GET /api/projects/:projectId/documents
export async function listDocuments(req, res) {
  const docs = await listDocumentVersions(req.user.organisationId, req.project._id);
  res.status(200).json({
    success: true,
    project: { id: String(req.project._id), name: req.project.name },
    count: docs.length,
    documents: docs.map((doc) => toPublicDocument(doc)),
  });
}

// GET /api/projects/:projectId/documents/:documentId
export async function getDocument(req, res) {
  const doc = await getDocumentVersion(req.user.organisationId, req.project._id, req.params.documentId);
  res.status(200).json({ success: true, document: toPublicDocument(doc, { includeContent: true }) });
}
