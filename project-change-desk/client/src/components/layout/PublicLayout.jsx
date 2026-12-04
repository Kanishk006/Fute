// Frame for pages visible without signing in (landing, login, 404).
import { Outlet } from 'react-router-dom';
import { useAuth } from '../../context/useAuth.js';
import { ButtonLink } from '../ui/Button.jsx';
import { BrandLink } from './AppLayout.jsx';

export default function PublicLayout() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="public">
      <header className="public__header">
        <BrandLink />
        {isAuthenticated ? (
          <ButtonLink to="/dashboard" variant="secondary" size="sm" iconRight="arrow-right">
            Open app
          </ButtonLink>
        ) : (
          <ButtonLink to="/login" variant="secondary" size="sm">
            Sign in
          </ButtonLink>
        )}
      </header>
      <main className="public__main" id="main-content">
        <Outlet />
      </main>
      <footer className="public__footer">Project Change Desk · Fictional demo data only</footer>
    </div>
  );
}
