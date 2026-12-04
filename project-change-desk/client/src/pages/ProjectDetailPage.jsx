// /projects/:projectId: version history, upload (designers) and comparisons.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import useAsync from '../hooks/useAsync.js';
import { listDocuments } from '../services/documentService.js';
import { getProjects } from '../services/projectService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import { Alert, EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import { ButtonLink } from '../components/ui/Button.jsx';
import DocumentUpload from '../components/DocumentUpload.jsx';
import VersionTable from '../components/VersionTable.jsx';
import DocumentViewer from '../components/DocumentViewer.jsx';
import ComparisonPanel from '../components/ComparisonPanel.jsx';
import { formatVersion, pluralise, roleLabel } from '../utils/format.js';

export default function ProjectDetailPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const isDesigner = user.role === 'designer';
  const [viewing, setViewing] = useState(null);

  const docs = useAsync(() => listDocuments(projectId), [projectId]);
  // For the description and approved version (the documents API returns only id + name).
  const projects = useAsync(() => getProjects(), []);
  const details = projects.data?.find((p) => p.id === projectId);
  const name = docs.data?.project.name ?? details?.name ?? 'Project';
  const documents = docs.data?.documents ?? [];

  if (docs.status === 'error') {
    const notFound = /not found/i.test(docs.error);
    return (
      <>
        <PageHeader title={notFound ? 'Project not found' : 'Project'} breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: notFound ? 'Not found' : 'Project' }]} />
        <section className="panel">
          {notFound ? (
            <EmptyState
              icon="folder"
              title="This project doesn't exist in your organisation"
              description="It may have been removed, or the link points to another organisation's project."
              action={<ButtonLink to="/projects">Back to projects</ButtonLink>}
            />
          ) : (
            <ErrorState message={docs.error} onRetry={docs.reload} />
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={name}
        description={details?.description || undefined}
        breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: name }]}
        meta={
          docs.status === 'ready' ? (
            <>
              <span>{pluralise(documents.length, 'version')}</span>
              <span>
                {details?.currentApprovedVersion ? `Approved version ${formatVersion(details.currentApprovedVersion)}` : 'No approved version yet'}
              </span>
            </>
          ) : null
        }
      />

      <div className="grid grid--main-aside">
        <div className="stack stack--lg" style={{ minWidth: 0 }}>
          <section className="panel" aria-labelledby="versions-title">
            <div className="panel__header">
              <div>
                <h2 id="versions-title" className="panel__title">
                  Version history
                </h2>
                <p className="panel__subtitle">Every upload is kept as a new, unchangeable version.</p>
              </div>
            </div>
            {docs.status === 'loading' ? (
              <LoadingState label="Loading versions…" />
            ) : documents.length === 0 ? (
              <EmptyState
                icon="file"
                title="No versions yet"
                description={isDesigner ? 'Upload the first version of this project brief.' : 'A designer has not uploaded a version yet.'}
              />
            ) : (
              <VersionTable documents={documents} onView={setViewing} />
            )}
          </section>

          {docs.status === 'ready' && (
            <section aria-labelledby="compare-title" className="stack">
              <div>
                <h2 id="compare-title">Compare versions</h2>
                <p className="text-muted text-sm" style={{ marginTop: 'var(--space-1)' }}>
                  See what changed between two versions and which departments are affected.
                </p>
              </div>
              <ComparisonPanel key={projectId} projectId={projectId} documents={documents} canCompare={isDesigner} />
            </section>
          )}
        </div>

        <aside className="stack project-aside">
          {isDesigner ? (
            <DocumentUpload projectId={projectId} onUploaded={() => docs.reload()} />
          ) : (
            <Alert tone="neutral" title="Read-only access">
              <p>
                You're signed in as <Badge outline>{roleLabel(user.role)}</Badge>. Only designers can upload versions and run comparisons.
              </p>
            </Alert>
          )}
          <div className="panel how-it-works">
            <div className="panel__body stack stack--sm">
              <h2 className="panel__title">How it works</h2>
              <ol className="steps">
                <li>Designers upload each revision of the brief as a new version.</li>
                <li>A comparison finds exact field changes; AI suggests the impact.</li>
                <li>Reviewers approve or reject every change.</li>
                <li>Affected departments are notified of approvals.</li>
              </ol>
            </div>
          </div>
        </aside>
      </div>

      <DocumentViewer projectId={projectId} document={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
