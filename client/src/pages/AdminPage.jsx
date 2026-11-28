import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Header from '../components/header';
import {
  getAdminAreas,
  getAdminAudit,
  startOsmImport,
} from '../api/admin';
import { ADMIN_TEXT, TEXT } from '../constants/dashboard';

const TABS = ['areas', 'audit'];
const PAGE_SIZE = 15;
const dateFormatter = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Karachi',
});

function formatTime(value) {
  if (!value) return ADMIN_TEXT.unknownTime;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? ADMIN_TEXT.unknownTime : dateFormatter.format(date);
}

function errorMessage(error, fallback) {
  return error.response?.data?.message || fallback;
}

function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');
  const tab = TABS.includes(queryTab) ? queryTab : 'areas';

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (next.get('tab') !== tab) {
      next.set('tab', tab);
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, tab]);

  return (
    <>
      <Header />
      <main className="dashboard-page admin-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{ADMIN_TEXT.title}</h1>
            <p className="page-subtitle">{ADMIN_TEXT.subtitle}</p>
          </div>
        </div>
        <nav className="admin-tabs" aria-label={ADMIN_TEXT.tabsLabel}>
          {TABS.map((item) => (
            <button
              type="button"
              key={item}
              className={`admin-tab${tab === item ? ' active' : ''}`}
              aria-current={tab === item ? 'page' : undefined}
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.set('tab', item);
                setSearchParams(next);
              }}
            >
              {ADMIN_TEXT.tabs[item]}
            </button>
          ))}
        </nav>
        {tab === 'areas' && <AreasTab />}
        {tab === 'audit' && <AuditTab />}
      </main>
    </>
  );
}

function AreasTab() {
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mutationError, setMutationError] = useState('');

  const refreshAreas = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      setAreas(await getAdminAreas());
    } catch (requestError) {
      setError(errorMessage(requestError, ADMIN_TEXT.loadError));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const requestId = window.setTimeout(() => refreshAreas(), 0);
    return () => window.clearTimeout(requestId);
  }, [refreshAreas]);

  const hasRunningImport = areas.some((area) => area.osmImport?.status === 'running');
  useEffect(() => {
    if (!hasRunningImport) return undefined;
    const intervalId = window.setInterval(() => refreshAreas(true), 5000);
    return () => window.clearInterval(intervalId);
  }, [hasRunningImport, refreshAreas]);

  async function importArea(area) {
    if (!window.confirm(ADMIN_TEXT.confirmOsmImport)) return;
    setNotice('');
    setMutationError('');
    try {
      await startOsmImport(area.id);
      setNotice(ADMIN_TEXT.osmImport);
      await refreshAreas(true);
    } catch (requestError) {
      const message = requestError.response?.data?.message;
      if (requestError.response?.status === 501 && message === ADMIN_TEXT.osmUnavailable) {
        setNotice(message);
      } else if (requestError.response?.status === 409) {
        setMutationError(message || ADMIN_TEXT.osmRunning);
        await refreshAreas(true);
      } else {
        setMutationError(message || ADMIN_TEXT.osmStartError);
      }
    }
  }

  return (
    <section className="admin-area-section" aria-labelledby="admin-areas-title">
      <h2 id="admin-areas-title" className="admin-visually-hidden">{ADMIN_TEXT.areaTitle}</h2>
      {(notice || mutationError) && (
        <p className={mutationError ? 'admin-error' : 'admin-notice'} aria-live="polite">
          {mutationError || notice}
        </p>
      )}
      {error ? (
        <div className="admin-error-state" aria-live="polite">
          <span>{error}</span>
          <button type="button" className="admin-secondary-button" onClick={() => refreshAreas()}>{ADMIN_TEXT.retry}</button>
        </div>
      ) : loading ? (
        <p className="admin-state" aria-live="polite">{ADMIN_TEXT.loading}</p>
      ) : (
        <div className="admin-area-grid">
          {areas.map((area) => {
            const state = area.osmImport?.status || 'idle';
            const lastImport = area.osmImport?.finishedAt || area.osmImport?.startedAt;
            return (
              <article className="chart-card admin-area-card" key={String(area.id)}>
                <div className="admin-section-heading">
                  <h3>{area.name}</h3>
                  <span className={`admin-import-status status-${state}`}>{ADMIN_TEXT.importStates?.[state] || state}</span>
                </div>
                <dl className="admin-area-facts">
                  <dt>{ADMIN_TEXT.incidentCount}</dt><dd>{area.incidentCount}</dd>
                  <dt>{ADMIN_TEXT.roadCount}</dt><dd>{area.roadCount}</dd>
                  <dt>{ADMIN_TEXT.lastImport}</dt><dd>{formatTime(lastImport)}</dd>
                </dl>
                {area.osmImport?.error && <p className="admin-error">{area.osmImport.error}</p>}
                <button
                  type="button"
                  className="admin-secondary-button"
                  disabled={state === 'running'}
                  onClick={() => importArea(area)}
                >
                  {ADMIN_TEXT.osmImport}
                </button>
              </article>
            );
          })}
          {!areas.length && <p className="admin-state">{ADMIN_TEXT.empty}</p>}
        </div>
      )}
    </section>
  );
}

function AuditTab() {
  const [filters, setFilters] = useState({ userId: '', action: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dateError, setDateError] = useState('');
  const [retry, setRetry] = useState(0);

  const refreshAudit = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const result = await getAdminAudit({
        userId: filters.userId || undefined,
        action: filters.action || undefined,
        from: filters.from || undefined,
        to: filters.to ? `${filters.to}T23:59:59.999Z` : undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setData(result);
    } catch (requestError) {
      setError(errorMessage(requestError, ADMIN_TEXT.loadError));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const requestId = window.setTimeout(() => refreshAudit(), 0);
    return () => window.clearTimeout(requestId);
  }, [refreshAudit, retry]);

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
    if (key === 'from' || key === 'to') {
      const next = { ...filters, [key]: value };
      setDateError(next.from && next.to && next.from > next.to ? ADMIN_TEXT.invalidDateRange : '');
    }
  }

  function detailsText(meta = {}) {
    const values = [];
    if (meta.from && meta.to) values.push(`${meta.from}${ADMIN_TEXT.transitionSeparator}${meta.to}`);
    if (meta.dept) values.push(`${ADMIN_TEXT.department}: ${ADMIN_TEXT.departments[meta.dept] || meta.dept}`);
    if (Array.isArray(meta.changedFields) && meta.changedFields.length) values.push(meta.changedFields.join(', '));
    if (meta.note) values.push(meta.note);
    if (meta.active !== undefined) values.push(meta.active ? ADMIN_TEXT.active : ADMIN_TEXT.inactive);
    return values.join(ADMIN_TEXT.detailSeparator) || ADMIN_TEXT.unknownTime;
  }

  return (
    <section className="chart-card admin-card" aria-labelledby="admin-audit-title">
      <h2 id="admin-audit-title">{ADMIN_TEXT.auditTitle}</h2>
      <div className="admin-audit-filters">
        <label className="admin-field">
          <span>{ADMIN_TEXT.auditUserId}</span>
          <input type="text" value={filters.userId} onChange={(event) => updateFilter('userId', event.target.value)} />
        </label>
        <label className="admin-field">
          <span>{ADMIN_TEXT.auditAction}</span>
          <select value={filters.action} onChange={(event) => updateFilter('action', event.target.value)}>
            <option value="">{ADMIN_TEXT.allActions}</option>
            {Object.entries(ADMIN_TEXT.actionsList).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label className="admin-field">
          <span>{ADMIN_TEXT.from}</span>
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => updateFilter('from', event.target.value)} />
        </label>
        <label className="admin-field">
          <span>{ADMIN_TEXT.to}</span>
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => updateFilter('to', event.target.value)} />
        </label>
      </div>
      {dateError && <p className="admin-error" aria-live="polite">{dateError}</p>}
      {error ? (
        <div className="admin-error-state" aria-live="polite">
          <span>{error}</span>
          <button type="button" className="admin-secondary-button" onClick={() => setRetry((value) => value + 1)}>{ADMIN_TEXT.retry}</button>
        </div>
      ) : loading ? (
        <p className="admin-state" aria-live="polite">{ADMIN_TEXT.loading}</p>
      ) : data.items.length ? (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  {[ADMIN_TEXT.time, ADMIN_TEXT.auditUser, ADMIN_TEXT.auditAction, ADMIN_TEXT.entity, ADMIN_TEXT.details].map((label) => <th scope="col" key={label}>{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.items.map((entry) => (
                  <tr key={String(entry._id)}>
                    <td>{formatTime(entry.at)}</td>
                    <td>{entry.user?.name || ADMIN_TEXT.unknownUser}</td>
                    <td>{ADMIN_TEXT.actionsList[entry.action] || entry.action}</td>
                    <td>{entry.entity}</td>
                    <td>{detailsText(entry.meta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} setPage={setPage} />
        </>
      ) : <p className="admin-state">{ADMIN_TEXT.noAudit}</p>}
    </section>
  );
}

function Pagination({ page, total, pageSize, setPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="admin-pagination">
      <span>{`${ADMIN_TEXT.page} ${page} ${ADMIN_TEXT.of} ${pages}`}</span>
      <div>
        <button type="button" className="admin-secondary-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{ADMIN_TEXT.previous}</button>
        <button type="button" className="admin-secondary-button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>{ADMIN_TEXT.next}</button>
      </div>
    </div>
  );
}

export default AdminPage;
