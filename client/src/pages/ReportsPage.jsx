import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  deleteReportHistory,
  downloadReportHistory,
  generateReport,
  getReportHistory,
  getReportPreview,
  getReportTypes,
} from '../api/reports';
import { getAreas, getDateRange } from '../api/dashboard';
import Header from '../components/header';
import ReportBuilder from '../components/reports/ReportBuilder';
import ReportPreview from '../components/reports/ReportPreview';
import RecentExports from '../components/reports/RecentExports';
import { REPORT_TEXT, TEXT } from '../constants/dashboard';
import { readDateRange, shiftDate } from '../utils/dateRange';

function makeDefaultForm(types, maxDate) {
  const type = types[0];
  return {
    type: type?.key || '',
    from: maxDate ? shiftDate(maxDate, -29) : '',
    to: maxDate || '',
    areaId: '',
    severity: [],
    format: type?.formats?.[0] || 'pdf',
    title: '',
    preparedFor: '',
    notes: '',
    sections: type?.sections?.map((section) => section.key) || [],
    targetMinutes: '15',
  };
}

function formFromQuery(types, maxDate, params) {
  const fallback = makeDefaultForm(types, maxDate);
  const type = types.find((item) => item.key === params.get('type')) || types[0];
  if (!type) return fallback;
  const requestedFormat = params.get('format');
  const format = type.formats.includes(requestedFormat) ? requestedFormat : type.formats[0];
  const dateRange = readDateRange(params);
  const hasDateQuery = Boolean(dateRange.from || dateRange.to);
  return {
    ...fallback,
    type: type.key,
    from: dateRange.from || fallback.from,
    to: dateRange.to || maxDate || fallback.to,
    areaId: params.get('areaId') || '',
    severity: (params.get('severity') || '').split(',').filter((value) => (
      ['fatal', 'injury', 'property'].includes(value)
    )),
    format,
    title: params.get('title') || '',
    preparedFor: params.get('preparedFor') || '',
    notes: params.get('notes') || '',
    sections: params.has('sections')
      ? (params.get('sections') || '').split(',').filter(Boolean)
      : type.sections.map((section) => section.key),
    targetMinutes: params.get('targetMinutes') || '15',
    hasDateQuery,
  };
}

function validateForm(form, report, maxDate) {
  const errors = {};
  if (!report || !report.type?.formats.includes(form.format)) errors.form = REPORT_TEXT.invalidType;
  if (!form.from || !form.to) errors.date = REPORT_TEXT.emptyDate;
  else {
    const from = Date.parse(`${form.from}T00:00:00Z`);
    const to = Date.parse(`${form.to}T00:00:00Z`);
    if (!Number.isFinite(from) || !Number.isFinite(to)) errors.date = REPORT_TEXT.invalidDate;
    else if (form.from > form.to) errors.date = REPORT_TEXT.invalidDateRange;
    else {
      const span = (to - from) / 86400000 + 1;
      if (span > 366) errors.date = REPORT_TEXT.dateSpan;
      else if (maxDate && form.to > maxDate) errors.date = REPORT_TEXT.dateAfterMax;
    }
  }
  if (form.type === 'response_times') {
    const target = Number(form.targetMinutes);
    if (!Number.isInteger(target) || target < 1 || target > 120) {
      errors.targetMinutes = REPORT_TEXT.invalidTarget;
    }
  }
  if (report?.type?.sections?.length && !form.sections.length) {
    errors.sections = REPORT_TEXT.chooseSection;
  }
  if (report?.type?.key === 'hotspot_ranking' && form.format === 'csv' && !form.sections.includes('ranking')) {
    errors.sections = REPORT_TEXT.chooseCsvSection;
  }
  if (report?.type?.key === 'cause_casualty_analysis'
    && form.format === 'csv'
    && !form.sections.some((section) => ['causes', 'vehicles', 'hour'].includes(section))) {
    errors.sections = REPORT_TEXT.chooseCsvSection;
  }
  if (report?.type?.sections?.length) {
    const allowed = new Set(report.type.sections.map((section) => section.key));
    if (form.sections.some((section) => !allowed.has(section))) {
      errors.sections = REPORT_TEXT.invalidType;
    }
  }
  return errors;
}

function requestParams(form, report) {
  const params = {
    type: form.type,
    from: form.from,
    to: form.to,
    areaId: form.areaId || undefined,
    severity: form.severity,
    format: form.format,
    title: form.title.trim() || undefined,
    preparedFor: form.preparedFor.trim() || undefined,
    notes: form.notes.trim() || undefined,
  };
  if (report?.type?.sections?.length) params.sections = form.sections;
  if (form.type === 'response_times') params.targetMinutes = Number(form.targetMinutes);
  return params;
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

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [types, setTypes] = useState([]);
  const [areas, setAreas] = useState([]);
  const [dateRange, setDateRange] = useState({ min: null, max: null });
  const [form, setForm] = useState(makeDefaultForm([], null));
  const [preset, setPreset] = useState('lastMonth');
  const [initialized, setInitialized] = useState(false);
  const [coreError, setCoreError] = useState('');
  const [coreRetry, setCoreRetry] = useState(0);
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [previewRetry, setPreviewRetry] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [announcementError, setAnnouncementError] = useState('');
  const [history, setHistory] = useState({ items: [], total: 0, page: 1, pageSize: 10 });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyRetry, setHistoryRetry] = useState(0);
  const [downloadingId, setDownloadingId] = useState('');
  const initialSearchParams = useRef(new URLSearchParams(searchParams));

  const report = useMemo(() => ({
    types,
    type: types.find((item) => item.key === form.type),
  }), [form.type, types]);
  const errors = useMemo(() => validateForm(form, report, dateRange.max), [dateRange.max, form, report]);
  const valid = Object.keys(errors).length === 0;
  const params = useMemo(() => requestParams(form, report), [form, report]);
  const paramsKey = useMemo(() => JSON.stringify(params), [params]);
  const [previewDataKey, setPreviewDataKey] = useState('');
  const [previewErrorKey, setPreviewErrorKey] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([getReportTypes(), getAreas(), getDateRange()])
      .then(([reportTypes, areaOptions, range]) => {
        if (!active) return;
        setTypes(reportTypes);
        setAreas(areaOptions);
        setDateRange(range);
        const fromQuery = formFromQuery(reportTypes, range.max, initialSearchParams.current);
        setForm(fromQuery);
        setPreset(initialSearchParams.current.get('preset') || (fromQuery.hasDateQuery ? 'custom' : 'lastMonth'));
        setInitialized(true);
        setCoreError('');
      })
      .catch(() => {
        if (active) {
          setCoreError(REPORT_TEXT.loadError);
          setInitialized(true);
        }
      });
    return () => { active = false; };
  }, [coreRetry]);

  useEffect(() => {
    if (!initialized || !form.type) return;
    const next = new URLSearchParams();
    next.set('type', form.type);
    if (form.from) next.set('from', form.from);
    if (form.to) next.set('to', form.to);
    if (form.areaId) next.set('areaId', form.areaId);
    if (form.severity.length) next.set('severity', form.severity.join(','));
    next.set('format', form.format);
    if (form.title) next.set('title', form.title);
    if (form.preparedFor) next.set('preparedFor', form.preparedFor);
    if (form.notes) next.set('notes', form.notes);
    if (report.type?.sections?.length) next.set('sections', form.sections.join(','));
    if (form.type === 'response_times') next.set('targetMinutes', form.targetMinutes);
    next.set('preset', preset);
    setSearchParams(next, { replace: true });
  }, [form, initialized, preset, report.type, setSearchParams]);

  useEffect(() => {
    if (!initialized || coreError) return undefined;
    if (!valid) return undefined;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setPreviewLoading(true);
      setPreviewError('');
      getReportPreview(params, { signal: controller.signal })
        .then((data) => {
          setPreviewData(data);
          setPreviewDataKey(paramsKey);
          setPreviewError('');
        })
        .catch((error) => {
          if (error.name !== 'CanceledError' && error.code !== 'ERR_CANCELED') {
            setPreviewErrorKey(paramsKey);
            getErrorMessage(error, REPORT_TEXT.previewError).then(setPreviewError);
          }
        })
        .finally(() => setPreviewLoading(false));
    }, 500);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [coreError, initialized, params, paramsKey, previewRetry, valid]);

  useEffect(() => {
    if (!initialized || coreError) return undefined;
    let active = true;
    const timeout = setTimeout(() => {
      setHistoryLoading(true);
      setHistoryError('');
      getReportHistory(historyPage)
        .then((result) => {
          if (!active) return;
          setHistory(result);
          setHistoryPage(result.page);
        })
        .catch(() => {
          if (active) setHistoryError(REPORT_TEXT.historyError);
        })
        .finally(() => {
          if (active) setHistoryLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [coreError, historyPage, historyRetry, initialized]);

  function applyPreset(value) {
    setPreset(value);
    if (value === 'custom' || !dateRange.max) return;
    let from = dateRange.max;
    if (value === 'lastMonth') from = shiftDate(dateRange.max, -29);
    if (value === 'lastThreeMonths') from = shiftDate(dateRange.max, -89);
    if (value === 'yearToDate') from = `${dateRange.max.slice(0, 4)}-01-01`;
    setForm((current) => ({ ...current, from, to: dateRange.max }));
  }

  function resetForm() {
    setForm(makeDefaultForm(types, dateRange.max));
    setPreset('lastMonth');
    setAnnouncement('');
    setAnnouncementError('');
  }

  function changeForm(next) {
      if (next.from !== form.from || next.to !== form.to) setPreset('custom');
    if (next.type !== form.type) {
      const nextType = types.find((item) => item.key === next.type);
      next.format = nextType?.formats[0] || '';
      next.sections = nextType?.sections.map((section) => section.key) || [];
      next.targetMinutes = next.type === 'response_times' ? '15' : '';
    }
    setForm(next);
  }

  async function handleGenerate(event) {
    event.preventDefault();
    if (!valid || generating) return;
    setGenerating(true);
    setAnnouncement('');
    setAnnouncementError('');
    try {
      const response = await generateReport(params);
      const filename = getFilename(response, `traffic-${form.type}-${form.from}_${form.to}.${form.format}`);
      downloadBlob(response.data, filename);
      setAnnouncement(`${REPORT_TEXT.ready}: ${filename} (${formatBytes(response.data.size)})`);
      setHistoryPage(1);
      setHistoryRetry((value) => value + 1);
    } catch (error) {
      setAnnouncementError(await getErrorMessage(error, REPORT_TEXT.generateError));
    } finally {
      setGenerating(false);
    }
  }

  async function handleHistoryDownload(item) {
    setDownloadingId(item._id);
    setAnnouncementError('');
    try {
      const response = await downloadReportHistory(item._id);
      const filename = getFilename(response, `traffic-${item.type}-${item.params.from}_${item.params.to}.${item.format}`);
      downloadBlob(response.data, filename);
      setAnnouncement(`${REPORT_TEXT.ready}: ${filename} (${formatBytes(response.data.size)})`);
    } catch (error) {
      setAnnouncementError(await getErrorMessage(error, REPORT_TEXT.downloadError));
    } finally {
      setDownloadingId('');
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(REPORT_TEXT.deleteConfirm)) return;
    try {
      await deleteReportHistory(item._id);
      setHistoryRetry((value) => value + 1);
    } catch {
      setAnnouncementError(REPORT_TEXT.deleteError);
    }
  }

  function handlePreset(value) {
    applyPreset(value);
  }

  function handlePreviewRetry() {
    setPreviewRetry((value) => value + 1);
  }

  return (
    <>
      <Header />
      <main className="reports-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{REPORT_TEXT.title}</h1>
            <p className="page-subtitle">{REPORT_TEXT.subtitle}</p>
          </div>
        </div>
        {coreError ? (
          <section className="report-card report-inline-error" aria-live="polite">
            <p>{coreError}</p>
            <button type="button" className="report-secondary-button" onClick={() => setCoreRetry((value) => value + 1)}>
              {REPORT_TEXT.retry}
            </button>
          </section>
        ) : !initialized ? <p>{REPORT_TEXT.loadingPage}</p> : (
          <>
            <form className="reports-layout" onSubmit={handleGenerate} noValidate>
              <ReportBuilder
                form={form}
                onChange={changeForm}
                report={report}
                areas={areas}
                maxDate={dateRange.max}
                preset={preset}
                onPreset={handlePreset}
                errors={errors}
                onReset={resetForm}
                disabled={!valid || generating}
                generating={generating}
              />
              <ReportPreview
                data={previewDataKey === paramsKey && valid ? previewData : null}
                loading={valid && (previewLoading || previewDataKey !== paramsKey)}
                error={previewErrorKey === paramsKey && valid ? previewError : ''}
                onRetry={handlePreviewRetry}
                format={form.format}
              />
              <RecentExports
                items={history.items}
                total={history.total}
                page={history.page}
                pageSize={history.pageSize}
                loading={historyLoading}
                error={historyError}
                onRetry={() => setHistoryRetry((value) => value + 1)}
                onPage={setHistoryPage}
                onDownload={handleHistoryDownload}
                onDelete={handleDelete}
                downloadingId={downloadingId}
              />
            </form>
            <div className="report-announcements" aria-live="polite">
              {announcement && <p>{announcement}</p>}
              {announcementError && <p className="report-announcement-error">{announcementError}</p>}
            </div>
          </>
        )}
      </main>
    </>
  );
}

export default ReportsPage;
