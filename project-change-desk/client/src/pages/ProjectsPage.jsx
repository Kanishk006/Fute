// /projects: every project the user's organisation owns (server-filtered).
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import useAsync from '../hooks/useAsync.js';
import { getProjects } from '../services/projectService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Icon from '../components/ui/Icon.jsx';
import Badge from '../components/ui/Badge.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import { formatDateTime, formatRelative, formatVersion, pluralise } from '../utils/format.js';

export default function ProjectsPage() {
  const { user } = useAuth();
  const projects = useAsync(() => getProjects(), []);

  return (
    <>
      <PageHeader
        title="Projects"
        description={`Projects in the ${user.organisation.name} workspace. Open one to see its document versions and comparisons.`}
        meta={projects.status === 'ready' ? <span>{pluralise(projects.data.length, 'project')}</span> : null}
      />

      <section className="panel">
        {projects.status === 'loading' && <LoadingState label="Loading projects…" />}
        {projects.status === 'error' && <ErrorState message={projects.error} onRetry={projects.reload} />}
        {projects.status === 'ready' && projects.data.length === 0 && (
          <EmptyState icon="folder" title="No projects yet" description="Projects created for your organisation will appear here." />
        )}
        {projects.status === 'ready' && projects.data.length > 0 && (
          <ul className="row-list">
            {projects.data.map((p) => (
              <li key={p.id}>
                <Link to={`/projects/${p.id}`} className="row-link">
                  <span className="row-link__icon">
                    <Icon name="folder" />
                  </span>
                  <span className="row-link__body">
                    <span className="row-link__title">{p.name}</span>
                    <span className="row-link__text">{p.description || 'No description'}</span>
                  </span>
                  <span className="row-link__meta">
                    {p.currentApprovedVersion ? (
                      <Badge tone="success" icon="check">
                        Approved {formatVersion(p.currentApprovedVersion)}
                      </Badge>
                    ) : (
                      <Badge outline>No approved version</Badge>
                    )}
                    <span className="text-xs text-muted" title={formatDateTime(p.updatedAt)}>
                      Updated {formatRelative(p.updatedAt)}
                    </span>
                  </span>
                  <Icon name="chevron-right" className="row-link__chevron" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
