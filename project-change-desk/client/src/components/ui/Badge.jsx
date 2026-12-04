// Badges and status labels. Status is NEVER shown by colour alone: every
// status badge has an icon and a text label.
import Icon from './Icon.jsx';

export default function Badge({ tone = 'neutral', icon, outline, className = '', children, ...rest }) {
  const cls = ['badge', tone !== 'neutral' && `badge--${tone}`, outline && 'badge--outline', className]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

// Every status the app displays, in one place.
const STATUS = {
  pending: { tone: 'pending', icon: 'clock', label: 'Pending review' },
  approved: { tone: 'success', icon: 'check-circle', label: 'Approved' },
  rejected: { tone: 'danger', icon: 'x-circle', label: 'Rejected' },
  verified: { tone: 'success', icon: 'shield', label: 'Evidence verified' },
  unverified: { tone: 'warning', icon: 'shield-alert', label: 'Unverified' },
  completed: { tone: 'success', icon: 'check', label: 'Completed' },
  failed: { tone: 'danger', icon: 'alert', label: 'Failed' },
  running: { tone: 'pending', icon: 'clock', label: 'Running' },
  inferred: { tone: 'neutral', icon: 'sparkle', label: 'Inferred by AI' },
  direct: { tone: 'primary', icon: 'quote', label: 'Stated in document' },
  unread: { tone: 'primary', icon: null, label: 'New' },
};

export function StatusBadge({ status, label, title }) {
  const s = STATUS[status] ?? { tone: 'neutral', icon: null, label: status };
  return (
    <Badge tone={s.tone} icon={s.icon} title={title}>
      {label ?? s.label}
    </Badge>
  );
}

const ROLE_TONES = { designer: 'primary', reviewer: 'pending', marketing: 'neutral', admin: 'warning' };
const ROLE_LABELS = { designer: 'Designer', reviewer: 'Reviewer', marketing: 'Marketing', admin: 'Admin' };

export function RoleBadge({ role }) {
  return (
    <Badge tone={ROLE_TONES[role] ?? 'neutral'} outline>
      {ROLE_LABELS[role] ?? role}
    </Badge>
  );
}

export function DepartmentList({ departments, emptyText = 'None identified' }) {
  if (!departments?.length) return <span className="text-muted text-sm">{emptyText}</span>;
  return (
    <span className="badge-list">
      {departments.map((d) => (
        <Badge key={d} icon="tag">
          {d}
        </Badge>
      ))}
    </span>
  );
}
