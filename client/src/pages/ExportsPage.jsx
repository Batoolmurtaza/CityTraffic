import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  deleteExportHistory,
  downloadExport,
  getExportCount,
  getExportDatasets,
  getExportHistory,
} from '../api/exports';
import { getAreas, getDateRange } from '../api/dashboard';
import FilterBar from '../components/FilterBar';
import Header from '../components/header';
import { EXPORT_TEXT, INCIDENT_TYPES, TEXT } from '../constants/dashboard';
import { formatDateDisplay, readIncidentFilters, shiftDate } from '../utils/dateRange';

const MAX_ROWS = 50000;
const PRESETS = ['last30', 'lastThreeMonths', 'yearToDate', 'custom'];

function defaultForm(datasets, maxDate) {
  const dataset = datasets[0];
  return {
    dataset: dataset?.key || '',
    format: dataset?.formats?.[0] || 'csv',
    from: maxDate ? shiftDate(maxDate, -29) : '',
    to: maxDate || '',
    areaId: '',
    severity: [],
    type: '',
  };
}

function formFromQuery(datasets, areas, maxDate, params) {
  const fallback = defaultForm(datasets, maxDate);
  const dataset = datasets.find((item) => item.key === params.get('dataset')) || datasets[0];
  if (!dataset) return fallback;
  const filters = readIncidentFilters(params);
  const requestedFormat = params.get('format');
  return {
    ...fallback,
    dataset: dataset.key,
    format: dataset.formats.includes(requestedFormat) ? requestedFormat : dataset.formats[0],
    from: filters.from || fallback.from,
    to: filters.to || maxDate || fallback.to,
    areaId: areas.some((area) => area._id === filters.areaId) ? filters.areaId : '',
    severity: filters.severity.filter((value) => ['fatal', 'injury', 'property'].includes(value)),
    type: INCIDENT_TYPES.some((item) => item.value === filters.type) ? filters.type : '',
  };
}

function validateForm(form, dataset, maxDate) {
  const errors = {};
  if (!dataset || !dataset.formats.includes(form.format)) errors.dataset = EXPORT_TEXT.invalidDataset;
  if (!form.from || !form.to) errors.date = EXPORT_TEXT.emptyDate;
  else {
    const from = Date.parse(`${form.from}T00:00:00.000Z`);
    const to = Date.parse(`${form.to}T00:00:00.000Z`);
    if (!Number.isFinite(from) || !Number.isFinite(to)) errors.date = EXPORT_TEXT.invalidDate;
    else if (form.from > form.to) errors.date = EXPORT_TEXT.invalidDateRange;
    else {
      const span = (to - from) / 86400000 + 1;
      if (span > 366) errors.date = EXPORT_TEXT.dateSpan;
      else if (maxDate && form.to > maxDate) errors.date = EXPORT_TEXT.dateAfterMax;
    }
  }
  return errors;
}

function formatCreatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EXPORT_TEXT.unknownDate;
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: 'Asia/Karachi',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getFilename(response, fallback) {
  const disposition = response.headers['content-disposition'] || '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      return fallback;
    }
  }
  return disposition.match(/filename="?([^";]+)"?/i)?.[1] || fallback;
}

async function getErrorMessage(error, fallback) {
  const data = error.response?.data;
  if (data && typeof data === 'object' && data.message) return data.message;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      if (parsed.message) return parsed.message;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ExportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [datasets, setDatasets] = useState([]);
  const [areas, setAreas] = useState([]);
  const [dateRange, setDateRange] = useState({ min: null, max: null });
  const [form, setForm] = useState(defaultForm([], null));
  const [preset, setPreset] = useState('last30');
  const [initialized, setInitialized] = useState(false);
  const [coreError, setCoreError] = useState('');
  const [coreRetry, setCoreRetry] = useState(0);
  const [countResult, setCountResult] = useState({ key: '', rowCount: null });
  const [countError, setCountError] = useState('');
  const [countErrorKey, setCountErrorKey] = useState('');
  const [countLoadingKey, setCountLoadingKey] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [announcementError, setAnnouncementError] = useState('');
  const [history, setHistory] = useState({ items: [], total: 0, page: 1, pageSize: 10 });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyRetry, setHistoryRetry] = useState(0);
  const initialParams = useRef(new URLSearchParams(searchParams));

  const dataset = useMemo(
    () => datasets.find((item) => item.key === form.dataset),
    [datasets, form.dataset],
  );
  const errors = useMemo(
    () => validateForm(form, dataset, dateRange.max),
    [dateRange.max, dataset, form],
  );
  const valid = Object.keys(errors).length === 0;
  const paramsKey = useMemo(() => JSON.stringify({
    ...form,
    severity: form.severity.join(','),
  }), [form]);
  const countReady = countResult.key === paramsKey && countResult.rowCount !== null;
  const countLoading = countLoadingKey === paramsKey;
  const canDownload = valid
    && countReady
    && !countLoading
    && countErrorKey !== paramsKey
    && countResult.rowCount > 0
    && countResult.rowCount <= MAX_ROWS;

  useEffect(() => {
    let active = true;
    Promise.all([getExportDatasets(), getAreas(), getDateRange()])
      .then(([datasetOptions, areaOptions, range]) => {
        if (!active) return;
        setDatasets(datasetOptions);
        setAreas(areaOptions);
        setDateRange(range);
        const fromQuery = formFromQuery(datasetOptions, areaOptions, range.max, initialParams.current);
        setForm(fromQuery);
        const queryPreset = initialParams.current.get('preset');
        setPreset(PRESETS.includes(queryPreset) ? queryPreset : (
          initialParams.current.has('from') || initialParams.current.has('to') ? 'custom' : 'last30'
        ));
        setCoreError('');
        setInitialized(true);
      })
      .catch(() => {
        if (active) {
          setCoreError(EXPORT_TEXT.optionsError);
          setInitialized(true);
        }
      });
    return () => { active = false; };
  }, [coreRetry]);

  useEffect(() => {
    if (!initialized || !form.dataset) return;
    const next = new URLSearchParams();
    next.set('dataset', form.dataset);
    next.set('format', form.format);
    if (form.from) next.set('from', form.from);
    if (form.to) next.set('to', form.to);
    if (form.areaId) next.set('areaId', form.areaId);
    if (form.severity.length) next.set('severity', form.severity.join(','));
    if (form.type) next.set('type', form.type);
    next.set('preset', preset);
    setSearchParams(next, { replace: true });
  }, [form, initialized, preset, setSearchParams]);

  useEffect(() => {
    if (!initialized || coreError || !valid) return undefined;
    const controller = new AbortController();
    let active = true;
    const timerId = window.setTimeout(() => {
      setCountLoadingKey(paramsKey);
      setCountError('');
      setCountErrorKey('');
      getExportCount(form, { signal: controller.signal })
        .then((result) => {
          if (active) setCountResult({ key: paramsKey, rowCount: result.rowCount });
        })
        .catch(async (error) => {
          if (active && error.name !== 'CanceledError' && error.code !== 'ERR_CANCELED') {
            setCountErrorKey(paramsKey);
            setCountError(await getErrorMessage(error, EXPORT_TEXT.countError));
          }
        })
        .finally(() => {
          if (active) setCountLoadingKey('');
        });
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [coreError, form, initialized, paramsKey, valid]);

  useEffect(() => {
    if (!initialized || coreError) return undefined;
    let active = true;
    const timerId = window.setTimeout(() => {
      setHistoryLoading(true);
      setHistoryError('');
      getExportHistory(historyPage)
        .then((result) => {
          if (!active) return;
          setHistory(result);
          setHistoryPage(result.page);
        })
        .catch(() => {
          if (active) setHistoryError(EXPORT_TEXT.historyError);
        })
        .finally(() => {
          if (active) setHistoryLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [coreError, historyPage, historyRetry, initialized]);

  function applyPreset(value) {
    setPreset(value);
    if (value === 'custom' || !dateRange.max) return;
    let from = dateRange.max;
    if (value === 'last30') from = shiftDate(dateRange.max, -29);
    if (value === 'lastThreeMonths') from = shiftDate(dateRange.max, -89);
    if (value === 'yearToDate') from = `${dateRange.max.slice(0, 4)}-01-01`;
    setForm((current) => ({ ...current, from, to: dateRange.max }));
  }

  function updateForm(next) {
    if (next.from !== form.from || next.to !== form.to) setPreset('custom');
    if (next.dataset !== form.dataset) {
      const nextDataset = datasets.find((item) => item.key === next.dataset);
      next.format = nextDataset?.formats[0] || '';
    }
    setForm(next);
  }

  function resetForm() {
    setForm(defaultForm(datasets, dateRange.max));
    setPreset('last30');
    setAnnouncement('');
    setAnnouncementError('');
  }

  async function performDownload(downloadParams, historyId = '') {
    setDownloading(true);
    setDownloadingId(historyId);
    setAnnouncement('');
    setAnnouncementError('');
    try {
      const response = await downloadExport(downloadParams);
      const filename = getFilename(
        response,
        `traffic-${downloadParams.dataset}-${downloadParams.from}_${downloadParams.to}.${downloadParams.format}`,
      );
      saveBlob(response.data, filename);
      setAnnouncement(`${EXPORT_TEXT.ready}: ${filename} (${formatBytes(response.data.size)})`);
      setHistoryPage(1);
      setHistoryRetry((value) => value + 1);
    } catch (error) {
      setAnnouncementError(await getErrorMessage(error, EXPORT_TEXT.downloadError));
    } finally {
      setDownloading(false);
      setDownloadingId('');
    }
  }

  function handleDownload(event) {
    event.preventDefault();
    if (!canDownload || downloading) return;
    return performDownload(form);
  }

  async function handleDelete(item) {
    if (!window.confirm(EXPORT_TEXT.deleteConfirm)) return;
    try {
      await deleteExportHistory(item._id);
      setHistoryPage(1);
      setHistoryRetry((value) => value + 1);
    } catch {
      setAnnouncementError(EXPORT_TEXT.deleteError);
    }
  }

  const historyPages = Math.max(1, Math.ceil(history.total / history.pageSize));

  return (
    <>
      <Header />
      <main className="reports-page exports-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{EXPORT_TEXT.title}</h1>
            <p className="page-subtitle">{EXPORT_TEXT.subtitle}</p>
          </div>
        </div>
        {coreError ? (
          <section className="report-card report-inline-error" aria-live="polite">
            <p>{coreError}</p>
            <button type="button" className="report-secondary-button" onClick={() => setCoreRetry((value) => value + 1)}>
              {EXPORT_TEXT.retry}
            </button>
          </section>
        ) : !initialized ? <p>{EXPORT_TEXT.loading}</p> : (
          <div className="exports-layout">
            <form className="report-card report-builder export-builder" onSubmit={handleDownload} noValidate>
              <h2>{EXPORT_TEXT.builderTitle}</h2>
              <label className="report-field">
                <span>{EXPORT_TEXT.dataset}</span>
                <select
                  value={form.dataset}
                  onChange={(event) => updateForm({ ...form, dataset: event.target.value })}
                  aria-label={EXPORT_TEXT.dataset}
                >
                  {datasets.map((item) => <option value={item.key} key={item.key}>{item.label}</option>)}
                </select>
              </label>
              <p className="report-description">{dataset?.description}</p>
              {errors.dataset && <p className="report-field-error">{errors.dataset}</p>}

              <div className="report-date-presets" aria-label={EXPORT_TEXT.presets}>
                {[
                  ['last30', EXPORT_TEXT.last30Days],
                  ['lastThreeMonths', EXPORT_TEXT.lastThreeMonths],
                  ['yearToDate', EXPORT_TEXT.yearToDate],
                  ['custom', EXPORT_TEXT.customRange],
                ].map(([value, label]) => (
                  <button
                    type="button"
                    className={preset === value ? 'selected' : ''}
                    key={value}
                    aria-pressed={preset === value}
                    onClick={() => applyPreset(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <FilterBar
                className="report-filter-panel"
                ariaLabel={EXPORT_TEXT.builderTitle}
                filters={{
                  ...form,
                  weather: '',
                  vehicle: '',
                }}
                areas={areas}
                maxDate={dateRange.max}
                visibleFields={['date', 'severity', 'type', 'area']}
                onChange={(filters) => updateForm({
                  ...form,
                  from: filters.from,
                  to: filters.to,
                  severity: filters.severity,
                  type: filters.type,
                  areaId: filters.areaId,
                })}
              />
              {errors.date && <p className="report-field-error">{errors.date}</p>}

              <fieldset className="report-choice-group">
                <legend>{EXPORT_TEXT.format}</legend>
                <div className="report-choice-row">
                  {(dataset?.formats || []).map((format) => (
                    <label className="report-choice-chip" key={format}>
                      <input
                        type="radio"
                        name="export-format"
                        value={format}
                        checked={form.format === format}
                        onChange={() => updateForm({ ...form, format })}
                      />
                      <span>{format === 'csv' ? EXPORT_TEXT.csv : EXPORT_TEXT.json}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <p className="export-row-count" aria-live="polite">
                {countLoading ? EXPORT_TEXT.counting : countReady
                  ? EXPORT_TEXT.aboutRows.replace('{count}', Number(countResult.rowCount).toLocaleString())
                  : countErrorKey === paramsKey ? countError : ''}
              </p>
              {countReady && countResult.rowCount === 0 && <p className="report-field-error">{EXPORT_TEXT.noRows}</p>}
              {countReady && countResult.rowCount > MAX_ROWS && <p className="report-field-error">{EXPORT_TEXT.maxRowsError}</p>}
              <div className="report-builder-actions">
                <button className="report-primary-button" type="submit" disabled={!canDownload || downloading}>
                  {downloading ? EXPORT_TEXT.downloading : EXPORT_TEXT.download}
                </button>
                <button className="report-secondary-button" type="button" onClick={resetForm}>
                  {EXPORT_TEXT.reset}
                </button>
              </div>
            </form>

            <section className="report-card report-recent export-history" aria-labelledby="exports-history-title">
              <h2 id="exports-history-title">{EXPORT_TEXT.historyTitle}</h2>
              {historyLoading ? (
                <p aria-live="polite">{EXPORT_TEXT.loadingHistory}</p>
              ) : historyError ? (
                <div className="report-inline-error" aria-live="polite">
                  <p>{historyError}</p>
                  <button className="report-secondary-button" type="button" onClick={() => setHistoryRetry((value) => value + 1)}>
                    {EXPORT_TEXT.retry}
                  </button>
                </div>
              ) : history.items.length ? (
                <ul className="report-export-list">
                  {history.items.map((item) => (
                    <li className="report-export-item" key={item._id}>
                      <div className="report-export-heading">
                        <strong>{datasets.find((option) => option.key === item.dataset)?.label || item.dataset}</strong>
                        <span className={`report-format-badge format-${item.format}`}>
                          {item.format === 'csv' ? EXPORT_TEXT.csv : EXPORT_TEXT.json}
                        </span>
                      </div>
                      <p>
                        {formatDateDisplay(item.params.from) || EXPORT_TEXT.unknownDate}
                        {' — '}
                        {formatDateDisplay(item.params.to) || EXPORT_TEXT.unknownDate}
                      </p>
                      <p>{formatCreatedAt(item.createdAt)}</p>
                      <p>{Number(item.rowCount || 0).toLocaleString()} {EXPORT_TEXT.rows}</p>
                      <p className="report-latest-note">{EXPORT_TEXT.latestData}</p>
                      <div className="report-export-actions">
                        <button
                          type="button"
                          className="report-secondary-button"
                          disabled={downloading}
                          onClick={() => performDownload(item.params, item._id)}
                        >
                          {downloadingId === item._id ? EXPORT_TEXT.downloading : EXPORT_TEXT.downloadAgain}
                        </button>
                        <button type="button" className="report-delete-button" onClick={() => handleDelete(item)}>
                          {EXPORT_TEXT.delete}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="report-empty-history">{EXPORT_TEXT.noHistory}</p>
              )}
              {!historyLoading && !historyError && history.total > history.pageSize && (
                <nav className="report-pagination" aria-label={EXPORT_TEXT.historyTitle}>
                  <button
                    className="report-secondary-button"
                    type="button"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((page) => page - 1)}
                  >
                    {EXPORT_TEXT.previous}
                  </button>
                  <span>{EXPORT_TEXT.page} {historyPage} {EXPORT_TEXT.of} {historyPages}</span>
                  <button
                    className="report-secondary-button"
                    type="button"
                    disabled={historyPage >= historyPages}
                    onClick={() => setHistoryPage((page) => page + 1)}
                  >
                    {EXPORT_TEXT.next}
                  </button>
                </nav>
              )}
            </section>
          </div>
        )}
        <div className="report-announcements" aria-live="polite">
          {announcement && <p>{announcement}</p>}
          {announcementError && <p className="report-announcement-error">{announcementError}</p>}
        </div>
      </main>
    </>
  );
}

export default ExportsPage;
