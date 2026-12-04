// Small, non-blocking confirmation messages ("Change approved").
// Shown in a corner (never over the main content's controls), announced to
// screen readers through an aria-live region, and dismissed automatically.
import { useCallback, useMemo, useRef, useState } from 'react';
import { ToastContext } from './toastContext.js';
import Icon from '../components/ui/Icon.jsx';
import Button from '../components/ui/Button.jsx';

const ICONS = { success: 'check-circle', danger: 'alert', info: 'info' };
const DURATION_MS = 5000;

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (tone, title, message) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-2), { id, tone, title, message }]); // at most 3 visible
      setTimeout(() => dismiss(id), tone === 'danger' ? DURATION_MS * 2 : DURATION_MS);
    },
    [dismiss],
  );

  const api = useMemo(
    () => ({
      success: (title, message) => show('success', title, message),
      error: (title, message) => show('danger', title, message),
      info: (title, message) => show('info', title, message),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" aria-live="polite" aria-relevant="additions">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`} role={t.tone === 'danger' ? 'alert' : 'status'}>
            <Icon name={ICONS[t.tone]} />
            <div className="toast__body">
              <p className="toast__title">{t.title}</p>
              {t.message && <p className="toast__message">{t.message}</p>}
            </div>
            <Button variant="ghost" size="sm" iconOnly icon="x" aria-label="Dismiss notification" onClick={() => dismiss(t.id)} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
