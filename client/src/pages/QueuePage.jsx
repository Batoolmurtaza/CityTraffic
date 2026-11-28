import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Header from '../components/header';
import FilterBar from '../components/FilterBar';
import { getQueue, getQueueIncident, transitionQueueIncident } from '../api/queue';
import { getAreas } from '../api/dashboard';
import {
  INCIDENT_TYPES,
  QUEUE_TEXT,
  SEVERITIES,
  TEXT,
} from '../constants/dashboard';

const STATUSES = ['pending', 'approved', 'rejected', 'dispatched', 'resolved'];
const EMPTY_COUNTS = Object.fromEntries(STATUSES.map((status) => [status, 0]));
const karachiDateTime = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Karachi',
});

function readInitialSearch() {
  return new URLSearchParams(window.location.search);
}

function formatAge(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  if (value < 60) return `${value} min ago`;
  if (value < 48 * 60) return `${Math.round(value / 60)} h ago`;
  return `${Math.round(value / 1440)} d ago`;
}

function dateTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? QUEUE_TEXT.unknownTime : karachiDateTime.format(date);
}

function severityName(value) {
  return SEVERITIES.find((item) => item.value === value)?.label || value || QUEUE_TEXT.unknownTime;
}

function statusName(value) {
  return QUEUE_TEXT.statuses[value] || value || QUEUE_TEXT.unknownTime;
}

function typeName(value) {
  return INCIDENT_TYPES.find((item) => item.value === value)?.label || value || QUEUE_TEXT.unknownTime;
}

function safePhotoUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function QueuePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState(() => {
    const value = readInitialSearch().get('status');
    return STATUSES.includes(value) ? value : 'pending';
  });
  const [filters, setFilters] = useState(() => {
    const initial = readInitialSearch();
    const severity = initial.get('severity');
    return {
      severity: severity ? severity.split(',').filter((value) => SEVERITIES.some((item) => item.value === value)) : [],
      areaId: initial.get('areaId') || '',
      q: initial.get('q') || '',
    };
  });
  const [searchInput, setSearchInput] = useState(() => readInitialSearch().get('q') || '');
  const [areas, setAreas] = useState([]);
  const [data, setData] = useState({ items: [], total: 0, counts: { ...EMPTY_COUNTS } });
  const [page, setPage] = useState(() => Math.max(1, Number(readInitialSearch().get('page')) || 1));
  const [sort, setSort] = useState(() => readInitialSearch().get('sort') === 'severity' ? 'severity' : 'occurredAt');
  const [order, setOrder] = useState(() => readInitialSearch().get('order') === 'asc' ? 'asc' : 'desc');
  const [selectedId, setSelectedId] = useState(() => readInitialSearch().get('id') || '');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [actionError, setActionError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [retryList, setRetryList] = useState(0);
  const [retryDetail, setRetryDetail] = useState(0);
  const [actionPending, setActionPending] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [department, setDepartment] = useState('police');
  const [durationMin, setDurationMin] = useState('');
  const alive = useRef(true);

  const refreshQueue = useCallback(async (silent = false) => {
    if (document.visibilityState !== 'visible') return;
    if (!silent) setLoading(true);
    setListError('');
    try {
      const result = await getQueue({
        status,
        severity: filters.severity.length ? filters.severity.join(',') : undefined,
        areaId: filters.areaId || undefined,
        q: filters.q || undefined,
        page,
        pageSize: 15,
        sort,
        order,
      });
      if (alive.current) setData({ ...result, counts: { ...EMPTY_COUNTS, ...result.counts } });
    } catch {
      if (alive.current) setListError(QUEUE_TEXT.loadError);
    } finally {
      if (alive.current && !silent) setLoading(false);
    }
  }, [filters.areaId, filters.q, filters.severity, order, page, sort, status]);

  useEffect(() => {
    alive.current = true;
    getAreas()
      .then((result) => {
        if (alive.current) setAreas(result);
      })
      .catch(() => {
        if (alive.current) setListError(QUEUE_TEXT.loadError);
      });
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    const initialRequest = window.setTimeout(() => refreshQueue(), 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshQueue(true);
    }, 30000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshQueue(true);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearTimeout(initialRequest);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [refreshQueue, retryList]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setFilters((current) => current.q === searchInput ? current : { ...current, q: searchInput });
      setPage(1);
    }, 400);
    return () => window.clearTimeout(timeoutId);
  }, [searchInput]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    next.set('status', status);
    next.set('page', String(page));
    next.set('sort', sort);
    next.set('order', order);
    if (filters.areaId) next.set('areaId', filters.areaId);
    else next.delete('areaId');
    if (filters.severity.length) next.set('severity', filters.severity.join(','));
    else next.delete('severity');
    if (filters.q) next.set('q', filters.q);
    else next.delete('q');
    if (selectedId) next.set('id', selectedId);
    else next.delete('id');
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [filters, order, page, searchParams, selectedId, setSearchParams, sort, status]);

  useEffect(() => {
    let active = true;
    const requestId = window.setTimeout(() => {
      if (!selectedId) {
        setDetailsLoading(false);
        return;
      }
      setDetailsLoading(true);
      setDetailError('');
      getQueueIncident(selectedId)
        .then((result) => {
          if (active) setDetail(result);
        })
        .catch(() => {
          if (active) {
            setDetail(null);
            setDetailError(QUEUE_TEXT.detailsError);
          }
        })
        .finally(() => {
          if (active) setDetailsLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(requestId);
    };
  }, [selectedId, retryDetail]);

  const totalPages = Math.max(1, Math.ceil(data.total / 15));
  const filterValues = useMemo(() => ({
    from: '',
    to: '',
    severity: filters.severity,
    areaId: filters.areaId,
    type: '',
    weather: '',
    vehicle: '',
  }), [filters.areaId, filters.severity]);

  function updateFilters(next) {
    setFilters((current) => ({
      ...current,
      severity: next.severity,
      areaId: next.areaId,
    }));
    setPage(1);
  }

  function resetFilters() {
    setFilters({ severity: [], areaId: '', q: '' });
    setSearchInput('');
    setPage(1);
  }

  function selectIncident(id) {
    setSelectedId(String(id));
    setAnnouncement('');
  }

  function sortBy(field) {
    if (sort === field) setOrder((current) => current === 'asc' ? 'desc' : 'asc');
    else {
      setSort(field);
      setOrder('desc');
    }
    setPage(1);
  }

  function handleRowKeyDown(event, index) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === 'ArrowDown' ? 1 : -1;
    const next = Math.max(0, Math.min(data.items.length - 1, index + offset));
    const row = document.querySelector(`[data-queue-index="${next}"]`);
    row?.focus();
    if (data.items[next]) selectIncident(data.items[next].id);
  }

  async function performTransition(to, extra = {}) {
    if (!detail || actionPending) return;
    setActionPending(true);
    setActionError('');
    try {
      const updated = await transitionQueueIncident(detail._id, { to, ...extra });
      setDetail(updated);
      setAnnouncement(QUEUE_TEXT[`action${to[0].toUpperCase()}${to.slice(1)}`]);
      setRejectOpen(false);
      setRejectReason('');
      setData((current) => {
        const counts = { ...current.counts };
        counts[detail.status] = Math.max(0, (counts[detail.status] || 0) - 1);
        counts[to] = (counts[to] || 0) + 1;
        return {
          ...current,
          items: current.items.filter((item) => String(item.id) !== String(detail._id)),
          total: Math.max(0, current.total - 1),
          counts,
        };
      });
      await refreshQueue(true);
    } catch (error) {
      if (error.response?.status === 409) {
        setActionError(QUEUE_TEXT.conflict);
        setRetryList((value) => value + 1);
        setRetryDetail((value) => value + 1);
      } else {
        setActionError(QUEUE_TEXT.actionError);
      }
    } finally {
      setActionPending(false);
    }
  }

  function confirmRejection(event) {
    event.preventDefault();
    const note = rejectReason.trim();
    if (!note || note.length > 200) {
      setActionError(QUEUE_TEXT.invalidReason);
      return;
    }
    performTransition('rejected', { note });
  }

  const detailPanel = (
    <aside className={`queue-detail-panel${selectedId ? ' mobile-open' : ''}`} aria-label={QUEUE_TEXT.detailsTitle}>
      <div className="queue-mobile-back">
        <button type="button" className="queue-secondary-button" onClick={() => setSelectedId('')}>
          {QUEUE_TEXT.back}
        </button>
      </div>
      {detailsLoading ? (
        <p className="queue-muted" aria-live="polite">{QUEUE_TEXT.loadingDetails}</p>
      ) : detailError ? (
        <div className="queue-error" aria-live="polite">
          <p>{detailError}</p>
          <button type="button" className="queue-secondary-button" onClick={() => setRetryDetail((value) => value + 1)}>
            {QUEUE_TEXT.retry}
          </button>
        </div>
      ) : !selectedId || !detail ? (
        <p className="queue-muted">{QUEUE_TEXT.selectIncident}</p>
      ) : (
        <>
          <div className="queue-detail-heading">
            <div>
              <p className="eyebrow">{QUEUE_TEXT.detailsTitle}</p>
              <h2>{detail.code || QUEUE_TEXT.unknownTime}</h2>
            </div>
            <span className={`status-badge status-${detail.status}`}>{statusName(detail.status)}</span>
          </div>

          {detail.possibleDuplicates?.length > 0 && (
            <section className="queue-duplicate-warning" aria-label={QUEUE_TEXT.duplicateWarning}>
              <h3>{QUEUE_TEXT.duplicateWarning}</h3>
              <p>{QUEUE_TEXT.possibleDuplicates}</p>
              {detail.possibleDuplicates.map((duplicate) => (
                <button
                  type="button"
                  className="queue-duplicate-link"
                  key={String(duplicate._id)}
                  onClick={() => selectIncident(duplicate._id)}
                >
                  {duplicate.code || duplicate.locationName || QUEUE_TEXT.unknownTime}
                  {Number.isFinite(duplicate.distanceMeters) && (
                    <span>{` · ${Math.round(duplicate.distanceMeters)} ${QUEUE_TEXT.distance}`}</span>
                  )}
                </button>
              ))}
            </section>
          )}

          <div className="queue-actions" aria-live="polite">
            {detail.status === 'pending' && (
              <>
                <div className="queue-action-buttons">
                  <button type="button" className="queue-primary-button" disabled={actionPending} onClick={() => performTransition('approved')}>
                    {QUEUE_TEXT.approve}
                  </button>
                  <button type="button" className="queue-danger-button" disabled={actionPending} onClick={() => setRejectOpen(true)}>
                    {QUEUE_TEXT.reject}
                  </button>
                </div>
                {rejectOpen && (
                  <form className="queue-reject-form" onSubmit={confirmRejection}>
                    <label className="queue-control">
                      <span>{QUEUE_TEXT.rejectReason}</span>
                      <textarea
                        maxLength={200}
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                        placeholder={QUEUE_TEXT.rejectPlaceholder}
                      />
                    </label>
                    <button type="submit" className="queue-danger-button" disabled={actionPending}>
                      {QUEUE_TEXT.confirmReject}
                    </button>
                  </form>
                )}
              </>
            )}
            {detail.status === 'approved' && (
              <div className="queue-action-form">
                <label className="queue-control">
                  <span>{QUEUE_TEXT.chooseDepartment}</span>
                  <select value={department} onChange={(event) => setDepartment(event.target.value)}>
                    <option value="police">{QUEUE_TEXT.police}</option>
                    <option value="rescue">{QUEUE_TEXT.rescue}</option>
                    <option value="fire">{QUEUE_TEXT.fire}</option>
                  </select>
                </label>
                <button type="button" className="queue-primary-button" disabled={actionPending} onClick={() => performTransition('dispatched', { dept: department })}>
                  {QUEUE_TEXT.dispatch}
                </button>
              </div>
            )}
            {detail.status === 'dispatched' && (
              <div className="queue-action-form">
                <label className="queue-control">
                  <span>{QUEUE_TEXT.optionalDuration}</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={durationMin}
                    onChange={(event) => setDurationMin(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="queue-primary-button"
                  disabled={actionPending || (durationMin !== '' && (!Number.isInteger(Number(durationMin)) || Number(durationMin) < 0))}
                  onClick={() => performTransition('resolved', durationMin === '' ? {} : { durationMin: Number(durationMin) })}
                >
                  {QUEUE_TEXT.resolve}
                </button>
              </div>
            )}
            {actionError && <p className="queue-error-message" aria-live="polite">{actionError}</p>}
          </div>
          <section className="queue-detail-section">
            <h3>{QUEUE_TEXT.facts}</h3>
            <dl className="queue-facts">
              <dt>{QUEUE_TEXT.incidentType}</dt><dd>{typeName(detail.type)}</dd>
              <dt>{QUEUE_TEXT.severity}</dt>
              <dd><span className={`severity-badge severity-${detail.severity}`}>{severityName(detail.severity)}</span></dd>
              <dt>{QUEUE_TEXT.status}</dt><dd>{statusName(detail.status)}</dd>
              <dt>{QUEUE_TEXT.location}</dt><dd>{detail.locationName || QUEUE_TEXT.unknownTime}</dd>
              <dt>{QUEUE_TEXT.taluka}</dt><dd>{detail.taluka || QUEUE_TEXT.unknownTime}</dd>
              <dt>{QUEUE_TEXT.occurredAt}</dt><dd>{dateTime(detail.occurredAt)}</dd>
              <dt>{QUEUE_TEXT.department}</dt>
              <dd>{detail.assignedDept ? QUEUE_TEXT[detail.assignedDept] || detail.assignedDept : QUEUE_TEXT.notAssigned}</dd>
              {detail.cause && <><dt>{QUEUE_TEXT.cause}</dt><dd>{detail.cause.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase())}</dd></>}
              {detail.casualties && (
                <>
                  <dt>{QUEUE_TEXT.casualties}</dt>
                  <dd>{`${QUEUE_TEXT.killed}: ${detail.casualties.killed ?? 0}, ${QUEUE_TEXT.injured}: ${detail.casualties.injured ?? 0}`}</dd>
                </>
              )}
            </dl>
          </section>

          {detail.impact && (
            <section className="queue-detail-section">
              <h3>{QUEUE_TEXT.impact}</h3>
              <dl className="queue-facts">
                <dt>{QUEUE_TEXT.delay}</dt><dd>{detail.impact.delayMin ?? 0}</dd>
                <dt>{QUEUE_TEXT.lanesBlocked}</dt><dd>{detail.impact.lanesBlocked ?? 0}</dd>
                <dt>{QUEUE_TEXT.congestion}</dt><dd>{detail.impact.congestionKm ?? 0}</dd>
                <dt>{QUEUE_TEXT.duration}</dt><dd>{detail.impact.durationMin ?? 0}</dd>
              </dl>
            </section>
          )}

          <section className="queue-detail-section">
            <h3>{QUEUE_TEXT.photos}</h3>
            {detail.photos?.length && detail.photos.some((photo) => safePhotoUrl(photo)) ? (
              <div className="queue-photo-list">
                {detail.photos.map((photo, index) => {
                  const photoUrl = safePhotoUrl(photo);
                  return photoUrl ? (
                    <a href={photoUrl} key={`${photoUrl}-${index}`} target="_blank" rel="noreferrer">
                      <img src={photoUrl} alt={`${QUEUE_TEXT.photos} ${index + 1}`} loading="lazy" />
                    </a>
                  ) : null;
                })}
              </div>
            ) : <p className="queue-muted">{QUEUE_TEXT.noPhotos}</p>}
          </section>

          <section className="queue-detail-section">
            <h3>{QUEUE_TEXT.statusHistory}</h3>
            {detail.statusHistory?.length ? (
              <ol className="queue-timeline">
                {[...detail.statusHistory].reverse().map((entry, index) => (
                  <li key={`${entry.status}-${entry.at}-${index}`}>
                    <strong>{statusName(entry.status)}</strong>
                    <time>{dateTime(entry.at)}</time>
                    <p>{QUEUE_TEXT.by} {entry.by?.name || QUEUE_TEXT.unknownUser}</p>
                    {entry.note && <p>{entry.note}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="queue-muted">{QUEUE_TEXT.noHistory}</p>}
          </section>

          <section className="queue-detail-section">
            <h3>{QUEUE_TEXT.auditLog}</h3>
            {detail.auditLogs?.length ? (
              <ul className="queue-audit-list">
                {detail.auditLogs.map((entry) => (
                  <li key={String(entry._id)}>
                    <strong>{entry.action}</strong>
                    <time>{dateTime(entry.at)}</time>
                    <p>{QUEUE_TEXT.by} {entry.user?.name || QUEUE_TEXT.unknownUser}</p>
                    {entry.meta?.from && entry.meta?.to && (
                      <p>{`${statusName(entry.meta.from)} → ${statusName(entry.meta.to)}`}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="queue-muted">{QUEUE_TEXT.noAudit}</p>}
          </section>

        </>
      )}
    </aside>
  );

  return (
    <>
      <Header />
      <main className="dashboard-page queue-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{QUEUE_TEXT.title}</h1>
            <p className="page-subtitle">{QUEUE_TEXT.subtitle}</p>
          </div>
        </div>

        <div className="queue-filters">
          <FilterBar
            filters={filterValues}
            areas={areas}
            onChange={updateFilters}
            onReset={resetFilters}
            visibleFields={['severity', 'area', 'reset']}
            ariaLabel={TEXT.filters}
            className="queue-filter-panel"
          />
          <label className="queue-control queue-search">
            <span>{QUEUE_TEXT.search}</span>
            <input
              type="search"
              value={searchInput}
              placeholder={QUEUE_TEXT.searchPlaceholder}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </label>
        </div>

        <nav className="queue-status-tabs" aria-label={QUEUE_TEXT.statusTabs}>
          {STATUSES.map((item) => (
            <button
              type="button"
              key={item}
              className={`queue-status-tab${status === item ? ' active' : ''}`}
              aria-current={status === item ? 'page' : undefined}
              onClick={() => {
                setStatus(item);
                setPage(1);
              }}
            >
              <span>{statusName(item)}</span>
              <span className="queue-count">{data.counts[item] || 0}</span>
            </button>
          ))}
        </nav>

        <div className="queue-workspace">
          <section className="queue-list-panel" aria-label={QUEUE_TEXT.tableLabel}>
            {listError ? (
              <div className="queue-error" aria-live="polite">
                <p>{listError}</p>
                <button type="button" className="queue-secondary-button" onClick={() => setRetryList((value) => value + 1)}>
                  {QUEUE_TEXT.retry}
                </button>
              </div>
            ) : (
              <>
                <div className="queue-table-wrap">
                  <table className="queue-table">
                    <thead>
                      <tr>
                        <th scope="col">{QUEUE_TEXT.columns.code}</th>
                        <th scope="col">{QUEUE_TEXT.columns.type}</th>
                        <th scope="col">
                          <button type="button" className="queue-sort-button" onClick={() => sortBy('severity')} aria-label={QUEUE_TEXT.sortBySeverity}>
                            {QUEUE_TEXT.columns.severity}
                          </button>
                        </th>
                        <th scope="col">{QUEUE_TEXT.columns.location}</th>
                        <th scope="col">
                          <button type="button" className="queue-sort-button" onClick={() => sortBy('occurredAt')} aria-label={QUEUE_TEXT.sortByTime}>
                            {QUEUE_TEXT.columns.occurredAt}
                          </button>
                        </th>
                        <th scope="col">{QUEUE_TEXT.columns.department}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        Array.from({ length: 6 }, (_, index) => (
                          <tr className="queue-skeleton-row" key={`skeleton-${index}`}>
                            <td colSpan="6"><span /></td>
                          </tr>
                        ))
                      ) : data.items.length ? data.items.map((item, index) => (
                        <tr
                          key={String(item.id)}
                          data-queue-index={index}
                          className={String(item.id) === selectedId ? 'selected' : ''}
                          tabIndex={0}
                          aria-selected={String(item.id) === selectedId}
                          onClick={() => selectIncident(item.id)}
                          onKeyDown={(event) => handleRowKeyDown(event, index)}
                        >
                          <td><strong>{item.code || QUEUE_TEXT.unknownTime}</strong></td>
                          <td>{typeName(item.type)}</td>
                          <td><span className={`severity-badge severity-${item.severity}`}>{severityName(item.severity)}</span></td>
                          <td className="cell-stack">
                            <span>{item.locationName || QUEUE_TEXT.unknownTime}</span>
                            <small>{item.taluka || ''}</small>
                          </td>
                          <td className="cell-stack">
                            <span>{dateTime(item.occurredAt)}</span>
                            <small>{formatAge(item.ageMin)}</small>
                          </td>
                          <td>{item.assignedDept ? QUEUE_TEXT[item.assignedDept] || item.assignedDept : QUEUE_TEXT.notAssigned}</td>
                        </tr>
                      )) : (
                        <tr><td className="queue-empty-row" colSpan="6">{QUEUE_TEXT.noIncidents}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="queue-pagination">
                  <span>{`${QUEUE_TEXT.page} ${page} ${QUEUE_TEXT.of} ${totalPages}`}</span>
                  <div>
                    <button type="button" className="queue-secondary-button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>
                      {QUEUE_TEXT.previous}
                    </button>
                    <button type="button" className="queue-secondary-button" disabled={page >= totalPages || loading} onClick={() => setPage((value) => value + 1)}>
                      {QUEUE_TEXT.next}
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
          {detailPanel}
        </div>
        <p className="visually-hidden" aria-live="polite">{announcement}</p>
      </main>
    </>
  );
}

export default QueuePage;
