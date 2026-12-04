// Wrap routes that need a logged-in user. Not logged in -> redirect to /login,
// remembering where the user wanted to go so we can send them back afterwards.
// `roles` (optional) limits a page to certain roles (e.g. admin-only Team page).
//
// This is a CONVENIENCE for the UI only. Real protection is on the server:
// every protected API endpoint checks the token and role itself.
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth.js';
import { EmptyState, LoadingState } from './ui/States.jsx';
import { ButtonLink } from './ui/Button.jsx';

export default function ProtectedRoute({ roles }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'checking') {
    return <LoadingState label="Checking your session…" />;
  }
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <EmptyState
        icon="lock"
        title="You don't have access to this page"
        description="This page is only available to administrators of your organisation."
        action={<ButtonLink to="/dashboard">Back to dashboard</ButtonLink>}
      />
    );
  }
  return <Outlet />;
}
