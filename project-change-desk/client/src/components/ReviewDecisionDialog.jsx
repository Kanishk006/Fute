// Confirm an approval or rejection of one change, with a comment
// (optional for approvals, required for rejections). The server enforces the
// reviewer role, the organisation and "decide only once".
import { useEffect, useRef, useState } from 'react';
import { approveChange, rejectChange } from '../services/reviewService.js';
import { ConfirmDialog } from './ui/Dialog.jsx';
import Field from './ui/Field.jsx';
import { Alert } from './ui/States.jsx';
import Icon from './ui/Icon.jsx';

const MAX = 1000;

export default function ReviewDecisionDialog({ decision, item, onClose, onDecided }) {
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [busy, setBusy] = useState(false);
  const textareaRef = useRef(null);
  const open = Boolean(decision && item);
  const isReject = decision === 'reject';

  useEffect(() => {
    if (open) {
      setComment('');
      setError('');
      setFieldError('');
    }
  }, [open, decision, item]);

  async function confirm() {
    const trimmed = comment.trim();
    if (isReject && !trimmed) {
      setFieldError('Explain why you are rejecting this change.');
      textareaRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = isReject ? await rejectChange(item.change.id, trimmed) : await approveChange(item.change.id, trimmed);
      onDecided(result);
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
      // Already decided by someone else, or gone: let the page refresh its list.
      if (err.status === 409 || err.status === 404) onDecided(null, err);
    } finally {
      setBusy(false);
    }
  }

  const change = item?.change;
  return (
    <ConfirmDialog
      open={open}
      title={isReject ? 'Reject this change?' : 'Approve this change?'}
      description={isReject ? 'The change will not be published. Your reason is saved in the audit history.' : 'Affected departments will be notified. Decisions are final and recorded in the audit history.'}
      confirmLabel={isReject ? 'Reject change' : 'Approve change'}
      confirmVariant={isReject ? 'danger-solid' : 'success'}
      busy={busy}
      onConfirm={confirm}
      onCancel={onClose}
      initialFocusRef={textareaRef}
    >
      {change && (
        <div className="stack">
          <div className="decision-summary">
            <p className="text-strong text-wrap">{change.field}</p>
            <p className="decision-summary__values text-wrap">
              <span className="diff__value diff__value--inline-old">{change.oldValue ?? 'Not present'}</span>
              <Icon name="arrow-right" />
              <span className="diff__value diff__value--inline-new">{change.newValue ?? 'Removed'}</span>
            </p>
            <p className="text-xs text-muted">
              {item.project?.name} · v{item.oldVersion} → v{item.newVersion}
            </p>
          </div>

          {change.verification?.status === 'unverified' && (
            <Alert tone="warning">The evidence for this change could not be verified. Check the documents before approving.</Alert>
          )}

          <Field
            label={isReject ? 'Reason for rejection' : 'Comment'}
            required={isReject}
            optional={!isReject}
            error={fieldError}
            hint={`${comment.length}/${MAX} characters`}
          >
            <textarea
              ref={textareaRef}
              className="textarea"
              rows={4}
              maxLength={MAX}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                if (fieldError) setFieldError('');
              }}
              disabled={busy}
              placeholder={isReject ? 'e.g. Exceeds the approved budget' : 'Optional note for the audit history'}
            />
          </Field>

          {error && (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
