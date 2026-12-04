// The React context object. AuthProvider fills it; useAuth() reads it.
// (Kept in its own file so AuthProvider.jsx only exports a component,
// which Vite's fast refresh prefers.)
import { createContext } from 'react';

export const AuthContext = createContext(null);
