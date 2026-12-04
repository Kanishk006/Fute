// Where the login token is kept in the browser.
//
// localStorage keeps the user logged in across page reloads and tabs.
// TRADE-OFF: any JavaScript running on this page can read localStorage, so
// if the site ever had an XSS bug, an attacker's script could steal the token.
// That is acceptable for this demo; see the README section "Token storage".
// Every access is wrapped in try/catch because storage can be blocked
// (private mode, strict privacy settings).
const KEY = 'pcd.authToken';

export function getToken() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // Storage unavailable: the user stays logged in until the page reloads.
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}

// Reads the expiry time ("exp") from the token WITHOUT verifying it. That's
// fine here: the server always verifies the token. We only use this to log the
// user out on time. Returns milliseconds since 1970, or null if unreadable.
export function getTokenExpiryMs(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload));
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}
