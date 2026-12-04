// The signed-in application frame:
//  - desktop (>= 1024px): fixed sidebar with navigation, organisation and user menu
//  - smaller screens: a top bar with a menu button that opens the same sidebar
//    as a drawer (focus moves into it, Esc and the backdrop close it)
// Navigation only shows pages the user's role can use; the server enforces
// every permission regardless.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth.js';
import useNavCounts from '../../hooks/useNavCounts.js';
import Icon from '../ui/Icon.jsx';
import Button from '../ui/Button.jsx';
import Menu from '../ui/Menu.jsx';
import { departmentLabel, initials, roleLabel } from '../../utils/format.js';

function navItems(user, counts) {
  return [
    { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/projects', label: 'Projects', icon: 'folder' },
    {
      to: '/reviews',
      label: 'Reviews',
      icon: 'review',
      count: user.role === 'reviewer' ? counts.pending : 0,
      countLabel: 'pending reviews',
    },
    { to: '/approved', label: 'Approved changes', icon: 'approved' },
    { to: '/notifications', label: 'Notifications', icon: 'bell', count: counts.unread, countLabel: 'unread' },
    ...(user.role === 'admin' ? [{ to: '/team', label: 'Team', icon: 'users' }] : []),
  ];
}

export function BrandLink({ to = '/' }) {
  return (
    <Link to={to} className="brand" aria-label="Project Change Desk home">
      <span className="brand__mark">
        <Icon name="logo" />
      </span>
      <span>Change Desk</span>
    </Link>
  );
}

function Sidebar({ user, counts, open, onClose, onNavigate, onLogout }) {
  const closeRef = useRef(null);

  // Drawer: move focus in when it opens; Esc closes it.
  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <aside className={`sidebar${open ? ' sidebar--open' : ''}`} id="app-sidebar" aria-label="Main">
      <div className="sidebar__top">
        <BrandLink to="/dashboard" />
        <Button ref={closeRef} className="sidebar__close" variant="ghost" iconOnly icon="x" aria-label="Close menu" onClick={onClose} />
        <div className="org-card">
          <span className="avatar avatar--sm avatar--square" aria-hidden="true">
            {initials(user.organisation.name)}
          </span>
          <div className="org-card__text">
            <div className="org-card__name">{user.organisation.name}</div>
            <div className="org-card__label">Organisation workspace</div>
          </div>
        </div>
      </div>

      <nav className="sidebar__nav" aria-label="Primary">
        <ul className="nav-list">
          {navItems(user, counts).map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} className="nav-item" onClick={onNavigate}>
                <Icon name={item.icon} />
                <span className="nav-item__label">{item.label}</span>
                {item.count > 0 && (
                  <span className="count-pill">
                    {item.count > 99 ? '99+' : item.count}
                    <span className="sr-only"> {item.countLabel}</span>
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="sidebar__footer">
        <Menu
          placement="up"
          header={
            <>
              <div className="text-strong">{user.name}</div>
              <div className="text-muted">{user.email}</div>
              <div className="text-muted">
                {roleLabel(user.role)} · {departmentLabel(user.department)} department
              </div>
            </>
          }
          items={[{ label: 'Sign out', icon: <Icon name="logout" />, onSelect: onLogout }]}
          trigger={(props) => (
            <button type="button" className="user-button" {...props} aria-label={`Account menu for ${user.name}`}>
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="user-button__text">
                <span className="user-button__name">{user.name}</span>
                <span className="user-button__meta">
                  {roleLabel(user.role)} · {departmentLabel(user.department)}
                </span>
              </span>
              <Icon name="chevron-up" />
            </button>
          )}
        />
      </div>
    </aside>
  );
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const counts = useNavCounts(user);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef(null);

  // Close the drawer whenever the page changes.
  useEffect(() => setDrawerOpen(false), [location.pathname]);

  // Dismissed with Esc, the close button or the backdrop: return focus to the
  // menu button. It can only be focused AFTER React re-renders, because the
  // top bar is inert while the drawer is open.
  const restoreFocus = useRef(false);
  function closeDrawer() {
    restoreFocus.current = true;
    setDrawerOpen(false);
  }
  useEffect(() => {
    if (!drawerOpen && restoreFocus.current) {
      restoreFocus.current = false;
      menuButtonRef.current?.focus();
    }
  }, [drawerOpen]);

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="topbar" inert={drawerOpen || undefined}>
        <BrandLink to="/dashboard" />
        <div className="topbar__actions">
          <Link to="/notifications" className="btn btn--ghost btn--icon icon-badge" aria-label={`Notifications${counts.unread ? `, ${counts.unread} unread` : ''}`}>
            <Icon name="bell" />
            {counts.unread > 0 && (
              <span className="count-pill" aria-hidden="true">
                {counts.unread > 99 ? '99+' : counts.unread}
              </span>
            )}
          </Link>
          <Button
            ref={menuButtonRef}
            variant="ghost"
            iconOnly
            icon="menu"
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="app-sidebar"
            onClick={() => setDrawerOpen(true)}
          />
        </div>
      </header>

      <div className={`drawer-backdrop${drawerOpen ? ' drawer-backdrop--open' : ''}`} onClick={closeDrawer} aria-hidden="true" />
      <Sidebar
        user={user}
        counts={counts}
        open={drawerOpen}
        onClose={closeDrawer}
        onNavigate={() => setDrawerOpen(false)}
        onLogout={handleLogout}
      />

      <main className="app__main" id="main-content" tabIndex={-1} inert={drawerOpen || undefined}>
        <div className="app__content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
