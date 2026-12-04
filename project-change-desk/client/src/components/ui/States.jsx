// Loading, empty, error and inline alert states, used on every page so they
// look and behave the same everywhere.
import Icon from './Icon.jsx';
import Button from './Button.jsx';

export function Spinner({ label = 'Loading' }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

export function LoadingState({ label = 'Loading…', compact, inline }) {
  const cls = ['state', compact && 'state--compact', inline && 'state--inline'].filter(Boolean).join(' ');
  return (
    <div className={cls} role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ icon = 'inbox', title, description, action, compact, tone }) {
  return (
    <div className={`state${compact ? ' state--compact' : ''}`}>
      <span className={`state__icon${tone ? ` state__icon--${tone}` : ''}`}>
        <Icon name={icon} />
      </span>
      <div className="stack stack--sm" style={{ alignItems: 'center' }}>
        <p className="state__title">{title}</p>
        {description && <p className="state__description">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry, compact }) {
  return (
    <div className={`state${compact ? ' state--compact' : ''}`} role="alert">
      <span className="state__icon state__icon--danger">
        <Icon name="alert" />
      </span>
      <div className="stack stack--sm" style={{ alignItems: 'center' }}>
        <p className="state__title">{title}</p>
        {message && <p className="state__description">{message}</p>}
      </div>
      {onRetry && (
        <Button icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

const ALERT_ICONS = { info: 'info', success: 'check-circle', warning: 'alert', danger: 'alert', neutral: 'info' };

export function Alert({ tone = 'neutral', title, children, action, role }) {
  return (
    <div className={`alert alert--${tone}`} role={role}>
      <Icon name={ALERT_ICONS[tone]} />
      <div className="alert__body">
        {title && <p className="alert__title">{title}</p>}
        {children}
      </div>
      {action && <div className="alert__action">{action}</div>}
    </div>
  );
}
