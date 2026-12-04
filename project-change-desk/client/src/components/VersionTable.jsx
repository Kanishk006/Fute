// Version history of a project's document: newest first, the latest marked,
// with uploader, date, size and a "View text" action.
import Badge from './ui/Badge.jsx';
import Button from './ui/Button.jsx';
import Icon from './ui/Icon.jsx';
import { formatDateTime, formatFileSize, formatNumber, formatRelative, formatVersion } from '../utils/format.js';

export default function VersionTable({ documents, onView }) {
  const latest = documents[0]?.version;
  return (
    <div className="table-wrap">
      <table className="table table--stack table--interactive">
        <caption className="sr-only">Document versions, newest first</caption>
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">File</th>
            <th scope="col">Uploaded by</th>
            <th scope="col">Uploaded</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <tr key={doc.id}>
              <td data-label="Version">
                <span className="version-cell">
                  <span className="version-tag">{formatVersion(doc.version)}</span>
                  {doc.version === latest && <Badge tone="primary">Latest</Badge>}
                </span>
              </td>
              <td data-label="File">
                <div className="file-cell">
                  <Icon name="file" />
                  <div style={{ minWidth: 0 }}>
                    <div className="table__primary">{doc.fileName}</div>
                    <div className="table__secondary">
                      {(doc.fileType ?? '').toUpperCase()}
                      {doc.fileSize != null && ` · ${formatFileSize(doc.fileSize)}`}
                      {doc.characterCount != null && ` · ${formatNumber(doc.characterCount)} characters`}
                    </div>
                  </div>
                </div>
              </td>
              <td data-label="Uploaded by">{doc.uploadedBy?.name ?? 'Unknown'}</td>
              <td data-label="Uploaded">
                <time dateTime={doc.uploadedAt} title={formatDateTime(doc.uploadedAt)}>
                  {formatRelative(doc.uploadedAt)}
                </time>
              </td>
              <td data-label="" className="table__actions">
                <Button size="sm" icon="eye" onClick={() => onView(doc)} aria-label={`View text of ${formatVersion(doc.version)}, ${doc.fileName}`}>
                  View text
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
