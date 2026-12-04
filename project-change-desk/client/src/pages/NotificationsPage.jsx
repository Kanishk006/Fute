// /notifications: the user's own in-app notifications. Unread items are marked
// with a dot AND a "New" label (not colour alone). Mark one or all as read.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/useToast.js';
import useAsync from '../hooks/useAsync.js';
import { notifyCountsChanged } from '../hooks/useNavCounts.js';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '../services/notificationService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Button from '../components/ui/Button.jsx';
import Segmented from '../components/ui/Segmented.jsx';
import Badge, { DepartmentList } from '../components/ui/Badge.jsx';
import Icon from '../components/ui/Icon.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import { formatDateTime, formatRelative } from '../utils/format.js';

const REASONS = {
  'affected-department': 'Your department is affected',
  'comparison-author': 'You ran this comparison',
};

export default function NotificationsPage() {
  const toast = useToast();
  const result = useAsync(() => getNotifications(), []);
  const [filter, setFilter] = useState('all');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const items = result.data?.notifications ?? [];
  const unread = result.data?.unreadCount ?? 0;
  const visible = filter === 'unread' ? items.filter((n) => !n.read) : items;

  async function markRead(n) {
    setBusyId(n.id);
    try {
      const updated = await markNotificationRead(n.id);
      result.setData((d) => ({
        notifications: d.notifications.map((x) => (x.id === n.id ? updated : x)),
        unreadCount: Math.max(0, d.unreadCount - 1),
      }));
      notifyCountsChanged();
    } catch (err) {
      toast.error('Could not mark as read', err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    setMarkingAll(true);
    try {
      const count = await markAllNotificationsRead();
      result.setData((d) => ({
        notifications: d.notifications.map((x) => (x.read ? x : { ...x, read: true, readAt: new Date().toISOString() })),
        unreadCount: 0,
      }));
      notifyCountsChanged();
      toast.success(count ? `Marked ${count} as read` : 'Everything was already read');
    } catch (err) {
      toast.error('Could not mark all as read', err.message);
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Approved changes that affect your department, or comparisons you ran."
        actions={
          <Button icon="check" onClick={markAll} loading={markingAll} disabled={unread === 0 || result.status !== 'ready'}>
            Mark all as read
          </Button>
        }
      />

      <div className="stack">
        <Segmented
          label="Filter notifications"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: items.length },
            { value: 'unread', label: 'Unread', count: unread },
          ]}
        />

        <section className="panel">
          {result.status === 'loading' && <LoadingState label="Loading notifications…" />}
          {result.status === 'error' && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.status === 'ready' && visible.length === 0 && (
            <EmptyState
              icon="bell"
              title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              description={
                filter === 'unread'
                  ? "You're all caught up."
                  : "You'll be notified here when a change affecting your department is approved."
              }
            />
          )}
          {visible.length > 0 && (
            <ul className="notification-list">
              {visible.map((n) => (
                <li key={n.id} className={`notification${n.read ? '' : ' notification--unread'}`}>
                  <span className="notification__marker" aria-hidden="true">
                    {!n.read && <span className="dot" />}
                  </span>
                  <span className="notification__icon" aria-hidden="true">
                    <Icon name="check-circle" />
                  </span>
                  <div className="notification__body">
                    <div className="notification__head">
                      <p className="notification__title">{n.title}</p>
                      {!n.read && <Badge tone="primary">New</Badge>}
                      <Badge outline>Change approved</Badge>
                    </div>
                    <p className="notification__message text-wrap">{n.message}</p>
                    <DepartmentList departments={n.departments} emptyText="" />
                    <p className="meta-list">
                      <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>
                        {formatRelative(n.createdAt)}
                      </time>
                      <span>{REASONS[n.reason] ?? 'Notification'}</span>
                      {n.project?.id && <Link to={`/projects/${n.project.id}`}>{n.project.name ?? 'Open project'}</Link>}
                    </p>
                  </div>
                  {!n.read && (
                    <Button size="sm" variant="ghost" onClick={() => markRead(n)} loading={busyId === n.id} aria-label={`Mark “${n.title}” as read`}>
                      Mark as read
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
