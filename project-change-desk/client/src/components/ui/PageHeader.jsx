// Page title area: optional breadcrumbs, title, description and actions.
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export function Breadcrumbs({ items }) {
  if (!items?.length) return null;
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`}>
              {last || !item.to ? (
                <span aria-current={last ? 'page' : undefined}>{item.label}</span>
              ) : (
                <Link to={item.to}>{item.label}</Link>
              )}
              {!last && <Icon name="chevron-right" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function PageHeader({ title, description, breadcrumbs, actions, meta }) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        <Breadcrumbs items={breadcrumbs} />
        <h1 className="page-header__title">{title}</h1>
        {description && <p className="page-header__description">{description}</p>}
        {meta && <div className="meta-list" style={{ marginTop: 'var(--space-2)' }}>{meta}</div>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}
