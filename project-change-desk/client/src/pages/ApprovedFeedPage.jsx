// /approved: approved changes only (the server filters by decision and
// organisation). A table on larger screens, labelled stacked rows on phones.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import useAsync from '../hooks/useAsync.js';
import { getApprovedChanges } from '../services/reviewService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Button from '../components/ui/Button.jsx';
import Icon from '../components/ui/Icon.jsx';
import { DepartmentList } from '../components/ui/Badge.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import { formatDate, formatDateTime, formatVersion, pluralise } from '../utils/format.js';

const PAGE = 25;
const MAX = 100; // the API returns at most 100 items

export default function ApprovedFeedPage() {
  const { user } = useAuth();
  const [limit, setLimit] = useState(PAGE);
  const feed = useAsync(() => getApprovedChanges(limit), [limit]);
  const items = feed.data ?? [];
  const canLoadMore = feed.status === 'ready' && items.length === limit && limit < MAX;

  return (
    <>
      <PageHeader
        title="Approved changes"
        description={`Every change approved by ${user.organisation.name} reviewers, newest first. Rejected and pending changes never appear here.`}
        meta={feed.status === 'ready' ? <span>Showing {pluralise(items.length, 'change')}</span> : null}
      />

      <section className="panel">
        {feed.status === 'loading' && <LoadingState label="Loading approved changes…" />}
        {feed.status === 'error' && <ErrorState message={feed.error} onRetry={feed.reload} />}
        {feed.status === 'ready' && items.length === 0 && (
          <EmptyState icon="approved" title="No approved changes yet" description="When a reviewer approves a change, it appears here." />
        )}
        {items.length > 0 && feed.status !== 'error' && (
          <div className="table-wrap">
            <table className="table table--stack">
              <caption className="sr-only">Approved changes, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Change</th>
                  <th scope="col">Before → after</th>
                  <th scope="col">Departments</th>
                  <th scope="col">Approved</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Change">
                      <div>
                        <div className="table__primary">{r.change.field}</div>
                        <div className="table__secondary">
                          {r.project ? <Link to={`/projects/${r.project.id}`}>{r.project.name}</Link> : 'Project'} ·{' '}
                          {formatVersion(r.change.oldVersion)} → {formatVersion(r.change.newVersion)}
                        </div>
                        {r.comment && <p className="feed-comment">“{r.comment}”</p>}
                      </div>
                    </td>
                    <td data-label="Before → after">
                      <span className="value-pair">
                        <span className="diff__value diff__value--inline-old">{r.change.oldValue ?? 'Not present'}</span>
                        <Icon name="arrow-right" />
                        <span className="diff__value diff__value--inline-new">{r.change.newValue ?? 'Removed'}</span>
                      </span>
                    </td>
                    <td data-label="Departments">
                      <DepartmentList departments={r.change.affectedDepartments} />
                    </td>
                    <td data-label="Approved">
                      <div>
                        <div className="nowrap">{r.reviewer?.name ?? 'Reviewer'}</div>
                        <div className="table__secondary">
                          <time dateTime={r.decidedAt} title={formatDateTime(r.decidedAt)}>
                            {formatDate(r.decidedAt)}
                          </time>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canLoadMore && (
          <div className="panel__footer" style={{ textAlign: 'center' }}>
            <Button size="sm" onClick={() => setLimit((l) => Math.min(l + PAGE, MAX))} loading={feed.status === 'loading'}>
              Show more
            </Button>
          </div>
        )}
      </section>
    </>
  );
}
