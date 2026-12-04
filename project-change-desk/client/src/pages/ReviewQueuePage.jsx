// /reviews: pending changes of the user's organisation, grouped by comparison.
// Reviewers get Approve / Reject (with a confirmation dialog); other roles see
// the same queue read-only. The server enforces all of this regardless.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import { useToast } from '../context/useToast.js';
import useAsync from '../hooks/useAsync.js';
import { notifyCountsChanged } from '../hooks/useNavCounts.js';
import { getPendingChanges } from '../services/reviewService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Button, { ButtonLink } from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import Icon from '../components/ui/Icon.jsx';
import { Alert, EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import ChangeCard from '../components/ChangeCard.jsx';
import ReviewDecisionDialog from '../components/ReviewDecisionDialog.jsx';
import { formatDateTime, formatRelative, formatVersion, pluralise } from '../utils/format.js';

function groupByComparison(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.comparisonId)) groups.set(item.comparisonId, { ...item, items: [] });
    groups.get(item.comparisonId).items.push(item);
  }
  return [...groups.values()];
}

export default function ReviewQueuePage() {
  const { user } = useAuth();
  const toast = useToast();
  const isReviewer = user.role === 'reviewer';
  const queue = useAsync(() => getPendingChanges(), []);
  const [dialog, setDialog] = useState({ decision: null, item: null });

  function closeDialog() {
    setDialog({ decision: null, item: null });
  }

  function handleDecided(result, err) {
    const item = dialog.item;
    if (result) {
      const approvedIt = result.review.decision === 'approved';
      toast.success(
        `${approvedIt ? 'Approved' : 'Rejected'} “${result.review.change.field}”`,
        approvedIt
          ? result.notificationsCreated
            ? `${pluralise(result.notificationsCreated, 'person', 'people')} notified.`
            : 'No one else needed to be notified.'
          : 'The reason was saved in the audit history.',
      );
      queue.setData((list) => list.filter((i) => i.changeId !== item.changeId));
      closeDialog();
      notifyCountsChanged();
    } else if (err) {
      toast.error('This change was already decided', err.message);
      closeDialog();
      queue.reload();
      notifyCountsChanged();
    }
  }

  const groups = queue.data ? groupByComparison(queue.data) : [];

  return (
    <>
      <PageHeader
        title="Reviews"
        description={`Changes in ${user.organisation.name} waiting for a decision. Each change is approved or rejected individually, and decisions are final.`}
        meta={queue.status === 'ready' ? <span>{pluralise(queue.data.length, 'pending change')}</span> : null}
        actions={
          <ButtonLink to="/approved" icon="approved">
            Approved changes
          </ButtonLink>
        }
      />

      <div className="stack stack--lg">
        {!isReviewer && (
          <Alert tone="info" title="View only">
            Only reviewers can approve or reject changes. You can follow their status here.
          </Alert>
        )}

        {queue.status === 'loading' && (
          <div className="panel">
            <LoadingState label="Loading pending changes…" />
          </div>
        )}
        {queue.status === 'error' && (
          <div className="panel">
            <ErrorState message={queue.error} onRetry={queue.reload} />
          </div>
        )}
        {queue.status === 'ready' && groups.length === 0 && (
          <div className="panel">
            <EmptyState
              icon="check-circle"
              tone="success"
              title="All caught up"
              description="There are no changes waiting for review. New comparisons will appear here."
              action={<ButtonLink to="/approved">See approved changes</ButtonLink>}
            />
          </div>
        )}

        {groups.map((group) => (
          <section key={group.comparisonId} className="review-group" aria-labelledby={`group-${group.comparisonId}`}>
            <header className="review-group__header">
              <div style={{ minWidth: 0 }}>
                <h2 id={`group-${group.comparisonId}`} className="review-group__title">
                  {group.project?.id ? <Link to={`/projects/${group.project.id}`}>{group.project.name}</Link> : 'Project'}
                  <span className="version-pair">
                    <Badge outline>{formatVersion(group.oldVersion)}</Badge>
                    <Icon name="arrow-right" />
                    <Badge outline>{formatVersion(group.newVersion)}</Badge>
                  </span>
                </h2>
                <p className="meta-list">
                  <span>{pluralise(group.items.length, 'pending change')}</span>
                  {group.comparedBy && <span>Compared by {group.comparedBy.name}</span>}
                  <span>
                    <time dateTime={group.comparedAt} title={formatDateTime(group.comparedAt)}>
                      {formatRelative(group.comparedAt)}
                    </time>
                  </span>
                </p>
              </div>
              {group.summary && (
                <details className="review-group__summary">
                  <summary>
                    <Icon name="sparkle" /> AI summary
                  </summary>
                  <p>{group.summary}</p>
                </details>
              )}
            </header>

            <div className="stack">
              {group.items.map((item) => (
                <ChangeCard
                  key={item.changeId}
                  change={item.change}
                  oldVersion={item.oldVersion}
                  newVersion={item.newVersion}
                  actions={
                    isReviewer ? (
                      <div className="review-actions">
                        <p className="review-actions__label">Your decision</p>
                        <Button variant="success" icon="check" block onClick={() => setDialog({ decision: 'approve', item })}>
                          Approve
                        </Button>
                        <Button variant="danger" icon="x" block onClick={() => setDialog({ decision: 'reject', item })}>
                          Reject
                        </Button>
                        <p className="text-xs text-muted">A reason is required to reject.</p>
                      </div>
                    ) : (
                      <div className="review-actions">
                        <p className="review-actions__label">Status</p>
                        <p className="text-sm text-muted">Waiting for a reviewer's decision.</p>
                      </div>
                    )
                  }
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      <ReviewDecisionDialog decision={dialog.decision} item={dialog.item} onClose={closeDialog} onDecided={handleDecided} />
    </>
  );
}
