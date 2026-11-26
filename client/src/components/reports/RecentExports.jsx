import { REPORT_TEXT } from '../../constants/dashboard';
import { formatDateDisplay } from '../../utils/dateRange';

function formatCreatedAt(value) {
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: 'Asia/Karachi',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function RecentExports({
  items,
  total,
  page,
  pageSize,
  loading,
  error,
  onRetry,
  onPage,
  onDownload,
  onDelete,
  downloadingId,
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <section className="report-card report-recent" aria-labelledby="report-recent-title">
      <h2 id="report-recent-title">{REPORT_TEXT.exportsTitle}</h2>
      {loading ? <p aria-live="polite">{REPORT_TEXT.loadingHistory}</p> : error ? (
        <div className="report-inline-error">
          <p>{error}</p>
          <button className="report-secondary-button" type="button" onClick={onRetry}>{REPORT_TEXT.retry}</button>
        </div>
      ) : !items.length ? <p className="report-empty-history">{REPORT_TEXT.recentEmpty}</p> : (
        <ul className="report-export-list">
          {items.map((item) => (
            <li className="report-export-item" key={item._id}>
              <div className="report-export-heading">
                <strong>{item.title}</strong>
                <span className={`report-format-badge format-${item.format}`}>{item.format.toUpperCase()}</span>
              </div>
              <p>{formatDateDisplay(item.params.from)} — {formatDateDisplay(item.params.to)}</p>
              <p>{formatCreatedAt(item.createdAt)}</p>
              <p>{Number(item.rowCount || 0).toLocaleString()} {REPORT_TEXT.incidentCount} · {Number(item.sizeBytes || 0).toLocaleString()} {REPORT_TEXT.bytes}</p>
              <p className="report-latest-note">{REPORT_TEXT.latestData}</p>
              <div className="report-export-actions">
                <button
                  type="button"
                  className="report-secondary-button"
                  disabled={Boolean(downloadingId)}
                  onClick={() => onDownload(item)}
                >
                  {downloadingId === item._id ? REPORT_TEXT.generating : REPORT_TEXT.downloadAgain}
                </button>
                <button type="button" className="report-delete-button" onClick={() => onDelete(item)}>
                  {REPORT_TEXT.delete}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && total > pageSize && (
        <nav className="report-pagination" aria-label={REPORT_TEXT.exportsTitle}>
          <button className="report-secondary-button" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            {REPORT_TEXT.previous}
          </button>
          <span>{REPORT_TEXT.page} {page} {REPORT_TEXT.of} {pages}</span>
          <button className="report-secondary-button" type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            {REPORT_TEXT.next}
          </button>
        </nav>
      )}
    </section>
  );
}

export default RecentExports;
