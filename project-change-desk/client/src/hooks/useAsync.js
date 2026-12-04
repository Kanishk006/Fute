// Loads data once (and again when `deps` change) with consistent states:
//   const { data, status, error, reload, setData } = useAsync(() => getProjects(), []);
// status: 'loading' | 'ready' | 'error'. A reload keeps showing the old data
// while the new data loads (no flicker).
import { useCallback, useEffect, useRef, useState } from 'react';

export default function useAsync(loader, deps) {
  const [state, setState] = useState({ status: 'loading', data: undefined, error: '' });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const callId = useRef(0);

  const run = useCallback(async () => {
    const id = ++callId.current;
    setState((s) => ({ ...s, status: s.data === undefined ? 'loading' : s.status, error: '' }));
    try {
      const data = await loaderRef.current();
      if (id === callId.current) setState({ status: 'ready', data, error: '' });
    } catch (err) {
      if (id === callId.current) setState((s) => ({ ...s, status: 'error', error: err.message }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    run();
    return () => {
      callId.current += 1; // ignore results that arrive after unmount / deps change
    };
  }, [run]);

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater }));
  }, []);

  return { ...state, reload: run, setData };
}
