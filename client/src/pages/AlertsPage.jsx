import { useCallback, useEffect, useRef, useState } from 'react';
import Header from '../components/header';
import {
  createAlertSubscription,
  deleteAlertSubscription,
  getAlertNotifications,
  getAlertSubscriptions,
  markAllAlertsSeen,
  updateAlertSubscription,
} from '../api/alerts';
import { getAreas, getRoads } from '../api/dashboard';
import { ALERT_TEXT, SEVERITIES, TEXT } from '../constants/dashboard';

const karachiDateTime = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Karachi',
});

const emptyForm = {
  kind: 'area',
  name: '',
  areaId: '',
  roadIds: [],
  minSeverity: 'injury',
};

function formatIncidentTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? ALERT_TEXT.unknownTime : karachiDateTime.format(date);
}

function AlertsPage() {
  const [subscriptions, setSubscriptions] = useState([]);
  const [areas, setAreas] = useState([]);
  const [roads, setRoads] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [pageError, setPageError] = useState('');
  const [loadingPage, setLoadingPage] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retryPage, setRetryPage] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsError, setNotificationsError] = useState('');
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const notificationsLoaded = useRef(false);
  const [markingSeen, setMarkingSeen] = useState(false);
  const [retryNotifications, setRetryNotifications] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getAlertSubscriptions(), getAreas(), getRoads()])
      .then(([saved, areaOptions, roadOptions]) => {
        if (!active) return;
        setSubscriptions(saved);
        setAreas(areaOptions);
        setRoads(roadOptions);
      })
      .catch(() => {
        if (active) setPageError(ALERT_TEXT.subscriptionsError);
      })
      .finally(() => {
        if (active) setLoadingPage(false);
      });
    return () => { active = false; };
  }, [retryPage]);

  const refreshNotifications = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    if (!notificationsLoaded.current) setNotificationsLoading(true);
    setNotificationsError('');
    try {
      const data = await getAlertNotifications(30);
      setNotifications(data.items);
      setUnreadCount(data.unreadCount);
    } catch {
      setNotificationsError(ALERT_TEXT.notificationsError);
    } finally {
      notificationsLoaded.current = true;
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialRequest = window.setTimeout(refreshNotifications, 0);
    const intervalId = window.setInterval(refreshNotifications, 60000);
    document.addEventListener('visibilitychange', refreshNotifications);
    return () => {
      window.clearTimeout(initialRequest);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshNotifications);
    };
  }, [refreshNotifications, retryNotifications]);

  function validateForm() {
    if (!form.name.trim() || form.name.trim().length > 60) return ALERT_TEXT.nameRequired;
    if (form.kind === 'area' && !form.areaId) return ALERT_TEXT.areaRequired;
    if (form.kind === 'route' && !form.roadIds.length) return ALERT_TEXT.roadRequired;
    return '';
  }

  async function submitForm(event) {
    event.preventDefault();
    const message = validateForm();
    setFormError(message);
    setMutationError('');
    if (message) return;
    const payload = {
      kind: form.kind,
      name: form.name.trim(),
      minSeverity: form.minSeverity,
      ...(form.kind === 'area' ? { areaId: form.areaId } : { roadIds: form.roadIds }),
    };
    setSaving(true);
    try {
      const created = await createAlertSubscription(payload);
      setSubscriptions((current) => [created, ...current]);
      setForm(emptyForm);
      setFormError('');
    } catch {
      setMutationError(ALERT_TEXT.saveError);
    } finally {
      setSaving(false);
    }
  }

  async function changeSubscription(id, updates) {
    const before = subscriptions;
    setMutationError('');
    setSubscriptions((current) => current.map((item) => (
      item._id === id ? { ...item, ...updates } : item
    )));
    try {
      const saved = await updateAlertSubscription(id, updates);
      setSubscriptions((current) => current.map((item) => item._id === id ? saved : item));
    } catch {
      setSubscriptions(before);
      setMutationError(ALERT_TEXT.updateError);
    }
  }

  async function removeSubscription(subscription) {
    if (!window.confirm(ALERT_TEXT.confirmDelete)) return;
    setMutationError('');
    try {
      await deleteAlertSubscription(subscription._id);
      setSubscriptions((current) => current.filter((item) => item._id !== subscription._id));
      refreshNotifications();
    } catch {
      setMutationError(ALERT_TEXT.deleteError);
    }
  }

  async function markAllRead() {
    setMarkingSeen(true);
    setNotificationsError('');
    try {
      await markAllAlertsSeen();
      setNotifications((current) => current.map((item) => ({ ...item, unread: false })));
      setUnreadCount(0);
    } catch {
      setNotificationsError(ALERT_TEXT.seenError);
    } finally {
      setMarkingSeen(false);
    }
  }

  return (
    <>
      <Header />
      <main className="dashboard-page alerts-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{ALERT_TEXT.title}</h1>
            <p className="page-subtitle">{ALERT_TEXT.subtitle}</p>
          </div>
        </div>
        <div className="alerts-layout">
          <section className="chart-card alert-card alert-feed" aria-labelledby="alerts-notifications-title">
            <div className="alert-card-heading">
              <h2 id="alerts-notifications-title">
                {ALERT_TEXT.notificationsTitle}
                {unreadCount > 0 && (
                  <span className="alert-unread-count" aria-label={`${unreadCount} ${ALERT_TEXT.unreadCount}`}>
                    {unreadCount}
                  </span>
                )}
              </h2>
              <button
                type="button"
                className="alert-mark-button"
                disabled={!unreadCount || markingSeen}
                onClick={markAllRead}
              >
                {markingSeen ? ALERT_TEXT.saving : ALERT_TEXT.markAllRead}
              </button>
            </div>
            {notificationsError && (
              <div className="alert-inline-error" aria-live="polite">
                {notificationsError}
                <button type="button" className="alert-text-button" onClick={() => setRetryNotifications((value) => value + 1)}>
                  {ALERT_TEXT.retry}
                </button>
              </div>
            )}
            {notificationsLoading ? (
              <p className="alert-state" aria-live="polite">{ALERT_TEXT.loadingNotifications}</p>
            ) : notifications.length ? (
              <ul className="alert-notification-list">
                {notifications.map((item, index) => (
                  <li
                    className={`alert-notification${item.unread ? ' is-unread' : ''}`}
                    key={`${item.incidentId}-${item.subscriptionName}-${index}`}
                  >
                    <span className="alert-unread-dot" aria-hidden="true" />
                    <div className="alert-notification-body">
                      <div className="alert-notification-title">
                        <h3>{item.locationName || ALERT_TEXT.locationUnavailable}</h3>
                        <span className={`severity-badge severity-${item.severity}`}>
                          {SEVERITIES.find((severity) => severity.value === item.severity)?.label || ALERT_TEXT.unknownSeverity}
                        </span>
                      </div>
                      <p>
                        {item.code} · {formatIncidentTime(item.occurredAt)} · {item.subscriptionName}
                        {item.unread && <span className="visually-hidden"> · {ALERT_TEXT.unread}</span>}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : !notificationsError && (
              <p className="alert-state">{ALERT_TEXT.noNotifications}</p>
            )}
          </section>
          <section className="chart-card alert-card alert-manage" aria-labelledby="alerts-subscriptions-title">
            <h2 id="alerts-subscriptions-title">{ALERT_TEXT.subscriptionsTitle}</h2>
            {pageError && (
              <div className="alert-inline-error" aria-live="polite">
                {pageError}
                <button
                  type="button"
                  className="alert-text-button"
                  onClick={() => {
                    setLoadingPage(true);
                    setPageError('');
                    setRetryPage((value) => value + 1);
                  }}
                >
                  {ALERT_TEXT.retry}
                </button>
              </div>
            )}
            {mutationError && <p className="alert-inline-error" aria-live="polite">{mutationError}</p>}
            {loadingPage ? (
              <p className="alert-state" aria-live="polite">{ALERT_TEXT.loadingSubscriptions}</p>
            ) : (
              <>
                <div className="alert-subscription-list">
                  {subscriptions.map((subscription) => (
                    <article className="alert-subscription" key={subscription._id}>
                      <div className="alert-subscription-heading">
                        <div>
                          <h3>{subscription.name}</h3>
                          <span className="alert-kind">{subscription.kind === 'area' ? ALERT_TEXT.areaKind : ALERT_TEXT.routeKind}</span>
                        </div>
                        <button
                          type="button"
                          className={`alert-toggle${subscription.enabled ? ' is-enabled' : ''}`}
                          aria-pressed={Boolean(subscription.enabled)}
                          aria-label={`${subscription.enabled ? ALERT_TEXT.disable : ALERT_TEXT.enable} ${subscription.name}`}
                          onClick={() => changeSubscription(subscription._id, { enabled: !subscription.enabled })}
                        >
                          <span />
                        </button>
                      </div>
                      <label className="alert-field">
                        <span>{ALERT_TEXT.minSeverity}</span>
                        <select
                          value={subscription.minSeverity}
                          onChange={(event) => changeSubscription(subscription._id, { minSeverity: event.target.value })}
                        >
                          {SEVERITIES.map((severity) => (
                            <option value={severity.value} key={severity.value}>{severity.label}</option>
                          ))}
                        </select>
                      </label>
                      <p className={`alert-status${subscription.enabled ? ' enabled' : ''}`}>
                        {subscription.enabled ? ALERT_TEXT.enabled : ALERT_TEXT.disabled}
                      </p>
                      <button
                        type="button"
                        className="alert-delete-button"
                        onClick={() => removeSubscription(subscription)}
                      >
                        {ALERT_TEXT.delete}
                      </button>
                    </article>
                  ))}
                  {!subscriptions.length && !pageError && (
                    <p className="alert-state">{ALERT_TEXT.noSubscriptions}</p>
                  )}
                </div>

                <form className="alert-form" onSubmit={submitForm} noValidate>
                  <h3>{ALERT_TEXT.addAlert}</h3>
                  <label className="alert-field">
                    <span>{ALERT_TEXT.name}</span>
                    <input
                      value={form.name}
                      maxLength={60}
                      onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                    />
                  </label>
                  <label className="alert-field">
                    <span>{ALERT_TEXT.kind}</span>
                    <select
                      value={form.kind}
                      onChange={(event) => setForm((current) => ({
                        ...current,
                        kind: event.target.value,
                        areaId: '',
                        roadIds: [],
                      }))}
                    >
                      <option value="area">{ALERT_TEXT.areaKind}</option>
                      <option value="route">{ALERT_TEXT.routeKind}</option>
                    </select>
                  </label>
                  {form.kind === 'area' ? (
                    <label className="alert-field">
                      <span>{ALERT_TEXT.area}</span>
                      <select value={form.areaId} onChange={(event) => setForm((current) => ({ ...current, areaId: event.target.value }))}>
                        <option value="">{ALERT_TEXT.area}</option>
                        {areas.map((area) => <option value={area._id} key={area._id}>{area.name}</option>)}
                      </select>
                      {!areas.length && <small>{ALERT_TEXT.noAreas}</small>}
                    </label>
                  ) : (
                    <label className="alert-field">
                      <span>{ALERT_TEXT.roads}</span>
                      <select
                        multiple
                        value={form.roadIds}
                        onChange={(event) => setForm((current) => ({
                          ...current,
                          roadIds: Array.from(event.target.selectedOptions, (option) => option.value),
                        }))}
                      >
                        {roads.map((road) => (
                          <option value={road._id} key={road._id}>{road.name || road.label}</option>
                        ))}
                      </select>
                      <small>{form.roadIds.length} {ALERT_TEXT.routeSelected}</small>
                      {!roads.length && <small>{ALERT_TEXT.noRoads}</small>}
                    </label>
                  )}
                  <label className="alert-field">
                    <span>{ALERT_TEXT.minSeverity}</span>
                    <select value={form.minSeverity} onChange={(event) => setForm((current) => ({ ...current, minSeverity: event.target.value }))}>
                      {SEVERITIES.map((severity) => (
                        <option value={severity.value} key={severity.value}>{severity.label}</option>
                      ))}
                    </select>
                  </label>
                  {formError && <p className="alert-inline-error" aria-live="polite">{formError}</p>}
                  <button className="alert-primary-button" type="submit" disabled={saving}>
                    {saving ? ALERT_TEXT.saving : ALERT_TEXT.save}
                  </button>
                </form>
              </>
            )}
          </section>

        </div>
      </main>
    </>
  );
}

export default AlertsPage;
