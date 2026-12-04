// One detected change: title + statuses, before/after values, evidence quotes,
// impact (departments, action, inferred vs stated, confidence), uncertainty
// and the review decision. Used by comparison results AND the review queue.
// `actions` (optional) renders in a separate column, e.g. Approve / Reject.
import { useId } from 'react';
import Icon from './ui/Icon.jsx';
import Badge, { DepartmentList, StatusBadge } from './ui/Badge.jsx';
import { Alert } from './ui/States.jsx';
import { formatDateTime, formatVersion } from '../utils/format.js';

function Confidence({ value }) {
  if (value === null || value === undefined) return <span className="text-muted text-sm">Not assessed</span>;
  const pct = Math.round(value * 100);
  return (
    <span className="confidence" title="The AI's own estimate. It is not proof that the assessment is correct.">
      <span className="confidence__track" aria-hidden="true">
        <span className="confidence__fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-sm">
        {pct}% <span className="text-muted">· AI estimate, not proof</span>
      </span>
    </span>
  );
}

function Value({ value, emptyLabel }) {
  return value === null || value === undefined ? (
    <span className="diff__value diff__value--empty">{emptyLabel}</span>
  ) : (
    <span className="diff__value">{value}</span>
  );
}

export default function ChangeCard({ change, oldVersion, newVersion, actions, defaultEvidenceOpen = true }) {
  const titleId = useId();
  const verified = change.verification?.status === 'verified';
  const reviewStatus = change.reviewStatus ?? 'pending';

  return (
    <article
      className={`change change--${reviewStatus}${verified ? '' : ' change--unverified'}${actions ? ' change--with-actions' : ''}`}
      aria-labelledby={titleId}
    >
      <div className="change__main">
        <header className="change__header">
          <h3 id={titleId} className="change__title">
            {change.field}
          </h3>
          <div className="badge-list">
            <StatusBadge status={reviewStatus} />
            <StatusBadge
              status={verified ? 'verified' : 'unverified'}
              title={verified ? 'Both quotes were found in the stored document text' : 'The quoted evidence could not be confirmed. Check it manually.'}
            />
            <Badge icon={change.source === 'deterministic' ? 'compare' : 'sparkle'} outline>
              {change.source === 'deterministic' ? 'Exact text match' : 'AI suggestion'}
            </Badge>
            {change.changeType !== 'modified' && <Badge outline>{change.changeType === 'added' ? 'Added field' : 'Removed field'}</Badge>}
          </div>
        </header>

        <div className="diff" role="group" aria-label="Previous and new value">
          <div className="diff__side diff__side--old">
            <span className="diff__label">
              <Icon name="minus" /> Before · {formatVersion(oldVersion)}
            </span>
            <Value value={change.oldValue} emptyLabel="Not present" />
          </div>
          <Icon name="arrow-right" className="diff__arrow" />
          <div className="diff__side diff__side--new">
            <span className="diff__label">
              <Icon name="plus" /> After · {formatVersion(newVersion)}
            </span>
            <Value value={change.newValue} emptyLabel="Removed" />
          </div>
        </div>

        <details className="evidence" open={defaultEvidenceOpen}>
          <summary>
            <Icon name="chevron-right" className="evidence__chevron" />
            Evidence from both versions
          </summary>
          <div className="evidence__grid">
            <figure className="evidence__quote">
              <figcaption>{formatVersion(oldVersion)}</figcaption>
              <blockquote>{change.oldEvidence ?? 'No text in this version'}</blockquote>
            </figure>
            <figure className="evidence__quote">
              <figcaption>{formatVersion(newVersion)}</figcaption>
              <blockquote>{change.newEvidence ?? 'No text in this version'}</blockquote>
            </figure>
          </div>
        </details>

        <dl className="impact">
          <div className="impact__row">
            <dt>Departments</dt>
            <dd>
              <DepartmentList departments={change.affectedDepartments} />
            </dd>
          </div>
          <div className="impact__row">
            <dt>Suggested action</dt>
            <dd className="text-wrap">{change.suggestedAction ?? <span className="text-muted">None suggested</span>}</dd>
          </div>
          <div className="impact__row">
            <dt>Impact basis</dt>
            <dd>
              <StatusBadge status={change.impactBasis === 'direct' ? 'direct' : 'inferred'} />
            </dd>
          </div>
          <div className="impact__row">
            <dt>Confidence</dt>
            <dd>
              <Confidence value={change.confidence} />
            </dd>
          </div>
        </dl>

        {change.uncertainty && (
          <Alert tone="warning" title="Uncertainty">
            <p className="text-wrap">{change.uncertainty}</p>
          </Alert>
        )}

        {reviewStatus !== 'pending' && (change.reviewedAt || change.reviewComment) && (
          <p className="change__decision">
            <Icon name={reviewStatus === 'approved' ? 'check-circle' : 'x-circle'} />
            <span className="text-wrap">
              {reviewStatus === 'approved' ? 'Approved' : 'Rejected'}
              {change.reviewedAt && ` on ${formatDateTime(change.reviewedAt)}`}
              {change.reviewComment && <>: “{change.reviewComment}”</>}
            </span>
          </p>
        )}
      </div>

      {actions && <aside className="change__actions" aria-label={`Review ${change.field}`}>{actions}</aside>}
    </article>
  );
}
