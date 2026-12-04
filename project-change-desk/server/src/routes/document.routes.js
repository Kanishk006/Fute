// Mounted at /api/projects/:projectId/documents (see project.routes.js).
// mergeParams lets this router read :projectId from the parent route.
import { Router } from 'express';
import { ROLES } from '../config/roles.js';
import { loadProject } from '../middleware/loadProject.js';
import { requireRole } from '../middleware/requireRole.js';
import { uploadDocument } from '../middleware/uploadDocument.js';
import {
  uploadDocumentVersion,
  listDocuments,
  getDocument,
} from '../controllers/document.controller.js';

const router = Router({ mergeParams: true });

// `authenticate` already ran in project.routes.js. Every route here first
// checks the project belongs to the user's organisation.
router.use(loadProject);

// Order matters: the role is checked BEFORE the file is read, so a reviewer's
// upload is rejected without the server receiving the whole file.
router.post('/', requireRole(ROLES.DESIGNER), uploadDocument, uploadDocumentVersion);
router.get('/', listDocuments); // any role in the organisation
router.get('/:documentId', getDocument); // any role in the organisation

export default router;
