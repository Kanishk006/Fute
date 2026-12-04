// ONE shared Axios instance for every API call in the app.
// The base URL comes from client/.env (VITE_API_URL), so nothing is hardcoded
// and the same code works locally and in production.
import axios from 'axios';
import { getToken } from './tokenStorage.js';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000, // ms
  headers: { 'Content-Type': 'application/json' },
});

// Attach the login token (if any) to every request: Authorization: Bearer <token>
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// AuthProvider registers a function here, called when the server says our
// token is no longer valid (expired, tampered, user deleted).
let onUnauthorized = null;
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

// Turn any failed request into a simple Error with a readable message,
// so components only need `error.message` (and `error.status` if useful).
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const message =
      error.response?.data?.message || // message from our Express error handler
      (error.request ? 'Cannot reach the server. Is the API running?' : error.message);

    // A 401 on a request that SENT a token means the session is over.
    // (A 401 from the login form itself just means wrong credentials.)
    if (status === 401 && error.config?.headers?.Authorization && onUnauthorized) {
      onUnauthorized(message);
    }

    const wrapped = new Error(message);
    wrapped.status = status;
    wrapped.details = error.response?.data?.details;
    return Promise.reject(wrapped);
  },
);

export default api;
