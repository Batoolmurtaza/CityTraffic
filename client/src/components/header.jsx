import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { getAlertNotifications } from '../api/alerts';
import { logout } from '../api/auth';
import { useAuth } from '../context/useAuth';
import { ALERT_NAV_TEXT, AUTH_TEXT, NAV_ITEMS, TEXT } from '../constants/dashboard';

const NAV_GROUPS = ['Overview', 'Operations', 'Data', 'System'];

// 24x24 stroke icons (Lucide-style), keyed by route.
const ICON_PATHS = {
  '/dashboard': 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  '/map': 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  '/hotspots': 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  '/queue': 'M4 6h16M4 12h16M4 18h10',
  '/alerts': 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  '/reports': 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  '/exports': 'M12 3v12M7 10l5 5 5-5M5 21h14',
  '/admin': 'M12 3 3 8l9 5 9-5-9-5zM3 13l9 5 9-5',
};

function NavIcon({ path }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={ICON_PATHS[path] || ICON_PATHS['/dashboard']} />
    </svg>
  );
}

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '?';
}

function Header() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [unreadCount, setUnreadCount] = useState(null);
  const [alertCountError, setAlertCountError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    const refreshCount = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const data = await getAlertNotifications(1);
        if (!active) return;
        setUnreadCount(data.unreadCount);
        setAlertCountError(false);
      } catch {
        if (active) setAlertCountError(true);
      }
    };

    refreshCount();
    const intervalId = window.setInterval(refreshCount, 60000);
    document.addEventListener('visibilitychange', refreshCount);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshCount);
    };
  }, [user]);

  async function signOut() {
    setLoggingOut(true);
    let notice;
    try {
      await logout();
    } catch {
      notice = AUTH_TEXT.signOutError;
    } finally {
      setUser(null);
      setLoggingOut(false);
      navigate('/login', { replace: true, state: notice ? { notice } : undefined });
    }
  }

  return (
    <header className={`site-header ${user ? 'is-authenticated' : 'is-guest'}`}>
      <NavLink className="brand" to="/dashboard">
        <span className="brand-mark" aria-hidden="true">HT</span>
        <span className="brand-copy">
          <span className="brand-name">{TEXT.appName}</span>
          <span className="brand-caption">{TEXT.cityName}</span>
        </span>
      </NavLink>
      {user && (
        <>
          <nav className="top-nav" aria-label={TEXT.mainNavigation}>
            {NAV_GROUPS.map((group) => (
              <div className="nav-group" key={group}>
                <span className="nav-group-label">{group}</span>
                {NAV_ITEMS.filter((item) => item.group === group).map((item) => (
                  <NavLink
                    key={item.label}
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                    to={item.path}
                  >
                    <NavIcon path={item.path} />
                    <span className="nav-label">{item.label}</span>
                    {item.label === 'Alerts' && (alertCountError || unreadCount > 0) && (
                      <span
                        className={`nav-alert-count${alertCountError ? ' has-error' : ''}`}
                        aria-label={alertCountError ? ALERT_NAV_TEXT.unavailable : `${unreadCount ?? 0} ${ALERT_NAV_TEXT.unread}`}
                        title={alertCountError ? ALERT_NAV_TEXT.unavailable : `${unreadCount ?? 0} ${ALERT_NAV_TEXT.unread}`}
                      >
                        {alertCountError ? '!' : unreadCount == null ? '…' : unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="header-account">
            <span className="header-avatar" aria-hidden="true">{initials(user.name)}</span>
            <span className="header-user-name">{user.name}</span>
            <button type="button" className="nav-link nav-auth-button" onClick={signOut} disabled={loggingOut}>
              {loggingOut ? AUTH_TEXT.signingOut : AUTH_TEXT.signOut}
            </button>
          </div>
        </>
      )}
    </header>
  );
}

export default Header;
