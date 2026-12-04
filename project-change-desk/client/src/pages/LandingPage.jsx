import { useAuth } from '../context/useAuth.js';
import { ButtonLink } from '../components/ui/Button.jsx';
import Icon from '../components/ui/Icon.jsx';

const STEPS = [
  { icon: 'upload', title: 'Upload revisions', text: 'Designers upload each new version of a project brief as TXT or PDF. Every version is kept.' },
  { icon: 'compare', title: 'Detect changes', text: 'Exact field comparison finds what changed. AI suggests which departments are affected.' },
  { icon: 'review', title: 'Review with evidence', text: 'Reviewers approve or reject each change, with quotes from both versions and a full audit trail.' },
  { icon: 'bell', title: 'Notify departments', text: 'Approved changes reach the people in affected departments, and only their organisation.' },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="landing">
      <section className="landing__hero">
        <span className="badge badge--primary">Document change management</span>
        <h1 className="landing__title">Know exactly what changed in every project brief, and who needs to act.</h1>
        <p className="landing__lede">
          Project Change Desk turns revised briefs into reviewed, evidence-backed changes for real-estate project teams.
        </p>
        <div className="btn-group" style={{ justifyContent: 'center' }}>
          <ButtonLink to={isAuthenticated ? '/dashboard' : '/login'} variant="primary" iconRight="arrow-right">
            {isAuthenticated ? 'Open dashboard' : 'Sign in to the demo'}
          </ButtonLink>
        </div>
      </section>

      <ol className="landing__steps">
        {STEPS.map((s, i) => (
          <li key={s.title} className="panel landing__step">
            <span className="landing__step-icon">
              <Icon name={s.icon} />
            </span>
            <span className="text-xs text-muted">Step {i + 1}</span>
            <h2 className="landing__step-title">{s.title}</h2>
            <p className="text-muted text-sm">{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
