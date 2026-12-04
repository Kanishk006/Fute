// One comparison: summary header (AI summary, counts, unchanged fields,
// warnings) followed by a card per change. Read-only. Reviewers decide on
// changes in the review queue.
import { Link } from 'react-router-dom';
import ChangeCard from './ChangeCard.jsx';
import Badge, { StatusBadge } from './ui/Badge.jsx';
import { Alert, EmptyState } from './ui/States.jsx';
import Icon from './ui/Icon.jsx';
import { formatDateTime, formatNumber, formatVersion, pluralise } from '../utils/format.js';

export default function ComparisonResult({ comparison: c }) {
  const pending = c.changes?.filter((ch) => ch.reviewStatus === 'pending').length ?? 0;

  return (
    <section className="stack" aria-label={`Comparison ${formatVersion(c.oldVersion)} to ${formatVersion(c.newVersion)}`}>
      <div className="panel">
        <div className="panel__header">
          <div>
            <h3 className="panel__title version-pair">
              <Badge outline>{formatVersion(c.oldVersion)}</Badge>
              <Icon name="arrow-right" />
              <Badge outline>{formatVersion(c.newVersion)}</Badge>
              <span>Comparison result</span>
            </h3>
            <p className="panel__subtitle">
              {c.createdBy ? `Run by ${c.createdBy.name}` : 'Run'} {c.completedAt && `on ${formatDateTime(c.completedAt)}`}
            </p>
          </div>
          <StatusBadge status={c.status} />
        </div>
        <div className="panel__body stack">
          <div className="summary">
            <Badge tone="primary" icon="sparkle">
              AI summary
            </Badge>
            <p className="summary__text">{c.summary}</p>
          </div>

          <div className="meta-list">
            <span>{pluralise(c.changeCount, 'change')}</span>
            {pending > 0 && <span>{pending} pending review</span>}
            {c.unverifiedCount > 0 && <span className="text-warning">{c.unverifiedCount} unverified</span>}
            {c.unchangedFields?.length > 0 && <span>Unchanged: {c.unchangedFields.join(', ')}</span>}
            {c.aiModel && <span>Model {c.aiModel}</span>}
            {c.usage?.totalTokens > 0 && <span>{formatNumber(c.usage.totalTokens)} tokens</span>}
          </div>

          {c.warnings?.length > 0 && (
            <Alert tone="warning" title="Verification warnings">
              <ul className="plain-list">
                {c.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}

          <Alert tone="info">
            These are suggestions that need human review. Reviewers approve or reject each change in{' '}
            <Link to="/reviews">Reviews</Link>.
          </Alert>
        </div>
      </div>

      {c.changes?.length === 0 ? (
        <div className="panel">
          <EmptyState compact icon="check-circle" title="No changes found" description="The two versions contain the same facts." />
        </div>
      ) : (
        c.changes?.map((change) => (
          <ChangeCard key={change.id} change={change} oldVersion={c.oldVersion} newVersion={c.newVersion} />
        ))
      )}
    </section>
  );
}
