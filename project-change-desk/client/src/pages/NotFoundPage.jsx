import { useAuth } from '../context/useAuth.js';
import { ButtonLink } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/States.jsx';

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="panel" style={{ maxWidth: 560, margin: 'var(--space-10) auto' }}>
      <EmptyState
        icon="inbox"
        title="Page not found"
        description="The page you're looking for doesn't exist or has moved."
        action={
          <ButtonLink to={isAuthenticated ? '/dashboard' : '/'} variant="primary">
            {isAuthenticated ? 'Go to dashboard' : 'Go to home page'}
          </ButtonLink>
        }
      />
    </div>
  );
}
