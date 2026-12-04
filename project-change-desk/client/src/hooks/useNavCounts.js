// Badge counts for the navigation: unread notifications (everyone) and
// pending reviews (reviewers). Refreshed on every page change and whenever
// a page fires `notifyCountsChanged()` (after approving, marking read...).
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getNotifications } from '../services/notificationService.js';
import { getPendingChanges } from '../services/reviewService.js';

const EVENT = 'app:counts-changed';

export function notifyCountsChanged() {
  window.dispatchEvent(new Event(EVENT));
}

export default function useNavCounts(user) {
  const location = useLocation();
  const [counts, setCounts] = useState({ unread: 0, pending: 0 });
  const isReviewer = user?.role === 'reviewer';

  useEffect(() => {
    if (!user) return undefined;
    let ignore = false;
    const refresh = async () => {
      try {
        const [notifications, pending] = await Promise.all([
          getNotifications(),
          isReviewer ? getPendingChanges() : Promise.resolve([]),
        ]);
        if (!ignore) setCounts({ unread: notifications.unreadCount, pending: pending.length });
      } catch {
        // Badges are a convenience; errors are shown on the pages themselves.
      }
    };
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => {
      ignore = true;
      window.removeEventListener(EVENT, refresh);
    };
  }, [user, isReviewer, location.pathname]);

  return counts;
}
