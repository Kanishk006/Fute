// /dashboard: a concise overview built ONLY from existing API data:
// projects, pending reviews, recently approved changes and unread notifications.
// No invented metrics, no charts.
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import useAsync from '../hooks/useAsync.js';
import { getProjects } from '../services/projectService.js';
import { getApprovedChanges, getPendingChanges } from '../services/reviewService.js';
import { getNotifications } from '../services/notificationService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Icon from '../components/ui/Icon.jsx';
import Badge from '../components/ui/Badge.jsx';
import { ButtonLink } from '../components/ui/Button.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import { departmentLabel, formatDateTime, formatRelative, formatVersion, roleLabel } from '../utils/format.js';

const FEED_LIMIT = 100;

function Stat({ icon, label, value, hint, to, loading }) {
  const content = (
    <>
      <span className="stat__label">
        <Icon name={icon} />
        {label}
      </span>
      <span className="stat__value">{loading ? <span className="skeleton" style={{ display: 'block', width: 40, height: 28 }} /> : value}</span>
      {hint && <span className="stat__hint">{hint}</span>}
    </>
  );
  return to ? (
    <Link to={to} className="stat">
      {content}
    </Link>
  ) : (
    <div className="stat">{content}</div>
  );
}

function Section({ title, subtitle, action, children }) {
  return (
    <section className="panel">
      <div className="panel__header">
        <div>
          <h2 className="panel__title">{title}</h2>
          {subtitle && <p className="panel__subtitle">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const ROLE_HINTS = {
  designer: 'Upload new versions of a project brief and run comparisons.',
  reviewer: 'Review detected changes and approve or reject each one.',
  marketing: 'Follow review status and approved changes that affect your team.',
  admin: 'Assign people to departments so the right teams are notified.',
};

export default function DashboardPage() {
  const { user } = useAuth();
  const projects = useAsync(() => getProjects(), []);
  const pending = useAsync(() => getPendingChanges(), []);
  const approved = useAsync(() => getApprovedChanges(FEED_LIMIT), []);
  const notifications = useAsync(() => getNotifications(), []);

  const approvedCount = approved.data?.length ?? 0;
  const isReviewer = user.role === 'reviewer';

  return (
    <>
      <PageHeader
        title={`Welcome back, ${user.name.split(' ')[0]}`}
        description={ROLE_HINTS[user.role]}
        meta={
          <>
            <span>{user.organisation.name}</span>
            <span>{roleLabel(user.role)}</span>
            <span>{departmentLabel(user.department)} department</span>
          </>
        }
        actions={
          isReviewer && pending.data?.length > 0 ? (
            <ButtonLink to="/reviews" variant="primary" icon="review">
              Review {pending.data.length} pending
            </ButtonLink>
          ) : user.role === 'admin' ? (
            <ButtonLink to="/team" variant="primary" icon="users">
              Manage departments
            </ButtonLink>
          ) : null
        }
      />

      <div className="stack stack--lg">
        <section className="panel" aria-label="Summary">
          <div className="grid grid--stats">
            <Stat icon="folder" label="Projects" to="/projects" loading={projects.status === 'loading'} value={projects.data?.length ?? '—'} />
            <Stat
              icon="review"
              label="Pending review"
              to="/reviews"
              loading={pending.status === 'loading'}
              value={pending.data?.length ?? '—'}
              hint={isReviewer ? 'Waiting for your decision' : 'Waiting for a reviewer'}
            />
            <Stat
              icon="approved"
              label="Approved changes"
              to="/approved"
              loading={approved.status === 'loading'}
              value={approved.data ? (approvedCount >= FEED_LIMIT ? `${FEED_LIMIT}+` : approvedCount) : '—'}
            />
            <Stat
              icon="bell"
              label="Unread notifications"
              to="/notifications"
              loading={notifications.status === 'loading'}
              value={notifications.data?.unreadCount ?? '—'}
            />
          </div>
        </section>

        <div className="grid grid--2">
          <Section
            title={isReviewer ? 'Needs your review' : 'Awaiting review'}
            subtitle="Most recent pending changes"
            action={<ButtonLink to="/reviews" variant="ghost" size="sm" iconRight="arrow-right">All</ButtonLink>}
          >
            {pending.status === 'loading' && <LoadingState compact />}
            {pending.status === 'error' && <ErrorState compact message={pending.error} onRetry={pending.reload} />}
            {pending.status === 'ready' && pending.data.length === 0 && (
              <EmptyState compact icon="check-circle" tone="success" title="All caught up" description="No changes are waiting for review." />
            )}
            {pending.status === 'ready' && pending.data.length > 0 && (
              <ul className="activity-list">
                {pending.data.slice(0, 5).map((item) => (
                  <li key={item.changeId} className="activity-item">
                    <span className="activity-item__icon activity-item__icon--pending">
                      <Icon name="clock" />
                    </span>
                    <div className="activity-item__body">
                      <p className="activity-item__title">
                        {item.change.field}
                        {item.change.verification?.status === 'unverified' && (
                          <Badge tone="warning" icon="shield-alert">
                            Unverified
                          </Badge>
                        )}
                      </p>
                      <p className="activity-item__meta">
                        {item.project?.name} · {formatVersion(item.oldVersion)} → {formatVersion(item.newVersion)} ·{' '}
                        <time dateTime={item.comparedAt} title={formatDateTime(item.comparedAt)}>
                          {formatRelative(item.comparedAt)}
                        </time>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Recently approved"
            subtitle="Latest decisions in your organisation"
            action={<ButtonLink to="/approved" variant="ghost" size="sm" iconRight="arrow-right">All</ButtonLink>}
          >
            {approved.status === 'loading' && <LoadingState compact />}
            {approved.status === 'error' && <ErrorState compact message={approved.error} onRetry={approved.reload} />}
            {approved.status === 'ready' && approved.data.length === 0 && (
              <EmptyState compact icon="approved" title="Nothing approved yet" description="Approved changes will appear here." />
            )}
            {approved.status === 'ready' && approved.data.length > 0 && (
              <ul className="activity-list">
                {approved.data.slice(0, 5).map((r) => (
                  <li key={r.id} className="activity-item">
                    <span className="activity-item__icon activity-item__icon--success">
                      <Icon name="check" />
                    </span>
                    <div className="activity-item__body">
                      <p className="activity-item__title">{r.change.field}</p>
                      <p className="activity-item__meta">
                        {r.project?.name} · {r.reviewer?.name} ·{' '}
                        <time dateTime={r.decidedAt} title={formatDateTime(r.decidedAt)}>
                          {formatRelative(r.decidedAt)}
                        </time>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section
          title="Projects"
          subtitle={`${user.organisation.name} workspace`}
          action={<ButtonLink to="/projects" variant="ghost" size="sm" iconRight="arrow-right">All projects</ButtonLink>}
        >
          {projects.status === 'loading' && <LoadingState compact />}
          {projects.status === 'error' && <ErrorState compact message={projects.error} onRetry={projects.reload} />}
          {projects.status === 'ready' && projects.data.length === 0 && <EmptyState compact icon="folder" title="No projects yet" />}
          {projects.status === 'ready' && projects.data.length > 0 && (
            <ul className="row-list">
              {projects.data.slice(0, 5).map((p) => (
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
                      <span className="text-xs text-muted">
                        {p.currentApprovedVersion ? `Approved ${formatVersion(p.currentApprovedVersion)}` : 'No approved version'}
                      </span>
                    </span>
                    <Icon name="chevron-right" className="row-link__chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
