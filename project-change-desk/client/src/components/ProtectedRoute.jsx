// Wrap routes that need a logged-in user. Not logged in -> redirect to /login,
// remembering where the user wanted to go so we can send them back afterwards.
//
// This is a CONVENIENCE for the UI only. Real protection is on the server:
// every protected API endpoint checks the token and role itself.
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import { LoadingState } from './ui/States.jsx';

export default function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'checking') {
    return <LoadingState label="Checking your session…" />;
  }
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}
