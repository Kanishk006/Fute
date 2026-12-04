// Compare two versions: pick the older ("base") and newer version, run the AI
// comparison (designers), browse past comparisons (everyone) and view a result.
import { useEffect, useState } from 'react';
import { compareVersions, getComparison, listComparisons } from '../services/comparisonService.js';
import { formatRelative, formatDateTime, formatVersion } from '../utils/format.js';
import { useToast } from '../context/useToast.js';
import { notifyCountsChanged } from '../hooks/useNavCounts.js';
import useAsync from '../hooks/useAsync.js';
import ComparisonResult from './ComparisonResult.jsx';
import Button from './ui/Button.jsx';
import Field from './ui/Field.jsx';
import Icon from './ui/Icon.jsx';
import Badge, { StatusBadge } from './ui/Badge.jsx';
import { Alert, LoadingState } from './ui/States.jsx';

export default function ComparisonPanel({ projectId, documents, canCompare }) {
  const toast = useToast();
  const versions = documents.map((d) => d.version).sort((a, b) => a - b);
  const latest = versions.at(-1);
  const previous = versions.at(-2);

  const [oldVersion, setOldVersion] = useState(previous ?? '');
  const [newVersion, setNewVersion] = useState(latest ?? '');
  const [running, setRunning] = useState(false);
  const [loadingResult, setLoadingResult] = useState(false);
  const [error, setError] = useState(null); // { message, retryable }
  const [result, setResult] = useState(null);

  const history = useAsync(() => listComparisons(projectId), [projectId]);

  // After a new upload, default to the two newest versions again.
  useEffect(() => {
    setOldVersion(previous ?? '');
    setNewVersion(latest ?? '');
  }, [latest, previous]);

  const invalidOrder = Number(oldVersion) >= Number(newVersion);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const { comparison, reused } = await compareVersions(projectId, Number(oldVersion), Number(newVersion));
      setResult(comparison);
      if (reused) toast.info('Showing the saved result', 'These versions were already compared, so no new AI request was made.');
      else toast.success('Comparison complete', `${comparison.changeCount} change(s) found between ${formatVersion(comparison.oldVersion)} and ${formatVersion(comparison.newVersion)}.`);
      notifyCountsChanged();
    } catch (err) {
      setResult(null);
      setError({
        message: err.details?.[0]?.message || err.message,
        retryable: err.details?.retryable ?? (err.status === undefined || err.status >= 500),
      });
    } finally {
      setRunning(false);
      history.reload();
    }
  }

  async function open(item) {
    if (item.status !== 'completed') {
      setResult(null);
      setOldVersion(item.oldVersion);
      setNewVersion(item.newVersion);
      setError({
        message: item.status === 'pending' ? 'This comparison is still running. Refresh in a moment.' : item.error?.message || 'This comparison failed.',
        retryable: item.status === 'failed' && (item.error?.retryable ?? true),
      });
      return;
    }
    setLoadingResult(true);
    setError(null);
    try {
      setResult(await getComparison(projectId, item.id));
    } catch (err) {
      setError({ message: err.message, retryable: false });
    } finally {
      setLoadingResult(false);
    }
  }

  if (versions.length < 2) {
    return (
      <Alert tone="neutral">
        Upload at least two versions to compare them.
      </Alert>
    );
  }

  const options = versions.map((v) => (
    <option key={v} value={v}>
      {formatVersion(v)}
      {v === latest ? ' (latest)' : ''}
    </option>
  ));

  return (
    <div className="stack">
      {canCompare ? (
        <div className="panel">
          <div className="panel__body">
            <div className="compare-form">
              <Field label="Base version (older)">
                <select className="select" value={oldVersion} onChange={(e) => setOldVersion(Number(e.target.value))} disabled={running}>
                  {options}
                </select>
              </Field>
              <Icon name="arrow-right" className="compare-form__arrow" />
              <Field label="Compare with (newer)">
                <select className="select" value={newVersion} onChange={(e) => setNewVersion(Number(e.target.value))} disabled={running}>
                  {options}
                </select>
              </Field>
              <Button variant="primary" icon="sparkle" onClick={run} loading={running} loadingText="Comparing…" disabled={invalidOrder}>
                Compare versions
              </Button>
            </div>
            <p className="field__hint" style={{ marginTop: 'var(--space-2)' }} aria-live="polite">
              {invalidOrder
                ? 'Choose an older base version and a newer version to compare with.'
                : running
                  ? 'Analysing both versions. This usually takes 5–30 seconds.'
                  : 'Facts are matched exactly in the text; AI suggests impacts. Results need review.'}
            </p>
          </div>
        </div>
      ) : (
        <Alert tone="neutral">Only designers can start a comparison. You can open past comparisons below.</Alert>
      )}

      {error && (
        <Alert
          tone="danger"
          title="Comparison failed"
          role="alert"
          action={
            error.retryable && canCompare ? (
              <Button size="sm" icon="refresh" onClick={run} loading={running}>
                Retry
              </Button>
            ) : null
          }
        >
          {error.message}
        </Alert>
      )}

      {history.data?.length > 0 && (
        <div className="past-comparisons">
          <span className="text-sm text-muted">Past comparisons</span>
          <ul className="chip-list">
            {history.data.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={result?.id === h.id}
                  onClick={() => open(h)}
                  title={`${formatDateTime(h.createdAt)}${h.createdBy ? ` · ${h.createdBy.name}` : ''}`}
                >
                  <span className="text-strong">
                    {formatVersion(h.oldVersion)} → {formatVersion(h.newVersion)}
                  </span>
                  {h.status === 'completed' ? (
                    <Badge outline>{h.changeCount} changes</Badge>
                  ) : (
                    <StatusBadge status={h.status === 'pending' ? 'running' : h.status} />
                  )}
                  <span className="text-xs text-muted">{formatRelative(h.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {loadingResult && <LoadingState compact label="Loading comparison…" />}
      {result && !loadingResult && <ComparisonResult comparison={result} />}
    </div>
  );
}
