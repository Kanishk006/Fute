// Holds "who is logged in" for the whole app.
//
// status:
//   'checking'       a token was found on page load; asking the server who it belongs to
//   'authenticated'  user is known (from the server, never from decoding the token)
//   'anonymous'      not logged in
//
// The user object always comes from the API (/auth/login or /auth/me), so the
// role and organisation shown are the server's, not values read from the token.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './authContext.js';
import * as authService from '../services/authService.js';
import { setUnauthorizedHandler } from '../services/api.js';
import { getToken, setToken, clearToken, getTokenExpiryMs } from '../services/tokenStorage.js';

const isExpired = (token) => {
  const exp = getTokenExpiryMs(token);
  return exp !== null && exp <= Date.now();
};

export default function AuthProvider({ children }) {
  const [token, setTokenState] = useState(() => getToken());
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (getToken() ? 'checking' : 'anonymous'));
  const [notice, setNotice] = useState(''); // e.g. "Session expired" shown on the login page

  const logout = useCallback((message = '') => {
    clearToken();
    setTokenState(null);
    setUser(null);
    setStatus('anonymous');
    setNotice(message);
  }, []);

  const login = useCallback(async (email, password) => {
    const result = await authService.login(email, password); // throws on 400/401
    setToken(result.token);
    setTokenState(result.token);
    setUser(result.user);
    setStatus('authenticated');
    setNotice('');
    return result.user;
  }, []);

  // Any API call that comes back 401 while we HAVE a token -> log out.
  useEffect(() => {
    setUnauthorizedHandler((message) => logout(message || 'Please log in again'));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // On page load: if a token was stored, ask the server who we are.
  useEffect(() => {
    const stored = getToken();
    if (!stored) return undefined;
    if (isExpired(stored)) {
      logout('Your session has expired. Please log in again.');
      return undefined;
    }

    let ignore = false;
    authService
      .getCurrentUser()
      .then((me) => {
        if (ignore) return;
        setUser(me);
        setStatus('authenticated');
      })
      .catch((err) => {
        if (ignore || err.status === 401) return; // 401 already handled by the interceptor
        // Server unreachable etc.: we can't confirm the session, so treat as logged out
        // but keep the token, so a reload after the API is back restores the session.
        setStatus('anonymous');
        setNotice(err.message);
      });
    return () => {
      ignore = true;
    };
  }, [logout]);

  // Log out automatically the moment the token expires, even if the user is idle.
  useEffect(() => {
    if (!token) return undefined;
    const exp = getTokenExpiryMs(token);
    if (exp === null) return undefined;
    // setTimeout can't wait longer than ~24.8 days; tokens here live hours, not weeks.
    const delay = Math.min(Math.max(exp - Date.now(), 0), 2 ** 31 - 1);
    const timer = setTimeout(
      () => logout('Your session has expired. Please log in again.'),
      delay,
    );
    return () => clearTimeout(timer);
  }, [token, logout]);

  const value = useMemo(
    () => ({ user, status, notice, isAuthenticated: status === 'authenticated', login, logout }),
    [user, status, notice, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
