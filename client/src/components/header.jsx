import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { getAlertNotifications } from '../api/alerts';
import { logout } from '../api/auth';
import { useAuth } from '../context/useAuth';
import { ALERT_NAV_TEXT, AUTH_TEXT, NAV_ITEMS, TEXT } from '../constants/dashboard';

const NAV_GROUPS = ['Overview', 'Operations', 'Data', 'System'];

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
                    <span className="nav-icon" aria-hidden="true">{item.short}</span>
                    <span>{item.label}</span>
                    {item.label === 'Alerts' && (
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
