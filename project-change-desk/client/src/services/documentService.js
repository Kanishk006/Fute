import api from './api.js';

const base = (projectId) => `/projects/${encodeURIComponent(projectId)}/documents`;

// GET /api/projects/:projectId/documents -> { project, documents } (newest first, no text)
export async function listDocuments(projectId) {
  const { data } = await api.get(base(projectId));
  return { project: data.project, documents: data.documents };
}

// GET /api/projects/:projectId/documents/:documentId -> one version WITH its text
export async function getDocument(projectId, documentId) {
  const { data } = await api.get(`${base(projectId)}/${encodeURIComponent(documentId)}`);
  return data.document;
}

// POST /api/projects/:projectId/documents (multipart/form-data, field "file")
// onProgress(percent) is called while the file is being sent.
export async function uploadDocument(projectId, file, onProgress) {
  const form = new FormData();
  form.append('file', file);

  const { data } = await api.post(base(projectId), form, {
    // Override the shared JSON default. Axios then lets the browser add the
    // multipart boundary itself.
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000, // uploads + PDF text extraction can take longer than normal calls
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    },
  });
  return data.document;
}
