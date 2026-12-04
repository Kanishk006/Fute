// Shows one version's extracted text in a large dialog with a scrollable,
// height-limited text area, so long documents never overwhelm the page.
import { useEffect, useState } from 'react';
import { getDocument } from '../services/documentService.js';
import { formatDateTime, formatNumber, formatVersion } from '../utils/format.js';
import Dialog from './ui/Dialog.jsx';
import Button from './ui/Button.jsx';
import { ErrorState, LoadingState } from './ui/States.jsx';

export default function DocumentViewer({ projectId, document: summary, onClose }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!summary) return undefined;
    let ignore = false;
    setDoc(null);
    setError('');
    getDocument(projectId, summary.id)
      .then((d) => !ignore && setDoc(d))
      .catch((err) => !ignore && setError(err.message));
    return () => {
      ignore = true;
    };
  }, [projectId, summary]);

  return (
    <Dialog
      open={Boolean(summary)}
      onClose={onClose}
      size="lg"
      title={summary ? `${formatVersion(summary.version)} · ${summary.fileName}` : ''}
      description={
        summary
          ? `Uploaded by ${summary.uploadedBy?.name ?? 'unknown'} on ${formatDateTime(summary.uploadedAt)} · ${formatNumber(summary.characterCount)} characters`
          : undefined
      }
      footer={<Button onClick={onClose}>Close</Button>}
    >
      {error && <ErrorState compact title="Could not load the text" message={error} />}
      {!doc && !error && <LoadingState compact label="Loading text…" />}
      {doc && (
        // React escapes this text: the document is displayed, never run as HTML.
        <pre className="document-text" tabIndex={0} aria-label="Extracted document text">
          {doc.content}
        </pre>
      )}
    </Dialog>
  );
}
