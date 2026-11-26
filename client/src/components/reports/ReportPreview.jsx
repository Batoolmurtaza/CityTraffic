import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import ChartCard from '../ChartCard';
import KpiCard from '../KpiCard';
import { REPORT_TEXT, TEXT } from '../../constants/dashboard';
import { formatDateDisplay } from '../../utils/dateRange';

function ReportTable({ table }) {
  return (
    <div className="report-table-wrap">
      <table className="report-table">
        <thead>
          <tr>{table.columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={`${table.title}-${index}`}>
              {table.columns.map((column) => <td key={column.key}>{row[column.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CsvPreview({ data }) {
  const rows = (data.csvRows || []).slice(0, 10);
  return (
    <div className="report-csv-preview">
      <p className="report-row-count">
        {REPORT_TEXT.totalRows}: <strong>{Number(data.rowCount || 0).toLocaleString()}</strong>
        {data.truncated && <span> · {REPORT_TEXT.truncated}</span>}
      </p>
      <h3>{REPORT_TEXT.csvColumns}</h3>
      <div className="report-columns">{data.csvColumns.map((column) => (
        <span className="report-filter-chip" key={column.key}>{column.label}</span>
      ))}</div>
      <h3>{REPORT_TEXT.firstRows}</h3>
      {rows.length ? (
        <ReportTable table={{ title: REPORT_TEXT.firstRows, columns: data.csvColumns, rows }} />
      ) : <p>{REPORT_TEXT.noPreview}</p>}
    </div>
  );
}

function ReportPreview({ data, loading, error, onRetry, format }) {
  if (loading) {
    return (
      <section className="report-card report-preview" aria-live="polite">
        <h2>{REPORT_TEXT.previewTitle}</h2>
        <div className="report-preview-skeleton" />
        <div className="report-preview-skeleton short" />
        <div className="report-preview-skeleton" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="report-card report-preview" aria-labelledby="report-preview-error">
        <h2 id="report-preview-error">{REPORT_TEXT.previewTitle}</h2>
        <div className="report-inline-error">
          <p>{error}</p>
          <button className="report-secondary-button" type="button" onClick={onRetry}>{REPORT_TEXT.retry}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="report-card report-preview" aria-labelledby="report-preview-title">
      <h2 id="report-preview-title">{REPORT_TEXT.previewTitle}</h2>
      {!data ? <p>{REPORT_TEXT.noPreview}</p> : (
        <article className="report-paper">
          <header className="report-paper-header">
            <p className="report-paper-eyebrow">{TEXT.appName}</p>
            <h3>{data.title}</h3>
            <p>{formatDateDisplay(data.from)} — {formatDateDisplay(data.to)}</p>
            <div className="report-filter-chips">
              {data.areaName && <span className="report-filter-chip">{data.areaName}</span>}
              {data.severity?.map((value) => <span className="report-filter-chip" key={value}>{value}</span>)}
              {data.preparedFor && <span className="report-filter-chip">{data.preparedFor}</span>}
            </div>
          </header>
          {data.incidentCount === 0 ? (
            <div className="report-empty-preview">{REPORT_TEXT.noIncidents}</div>
          ) : format === 'csv' ? <CsvPreview data={data} /> : (
            <>
              {data.kpis?.length > 0 && (
                <div className="report-preview-kpis">
                  {data.kpis.map((item) => (
                    <div className="report-preview-kpi" key={item.key}>
                      <KpiCard
                        title={item.label}
                        value={typeof item.value === 'number' ? item.value.toLocaleString() : item.value}
                        hideChange
                        className="report-kpi-card"
                      />
                      {item.change !== undefined && (
                        <span>
                          {typeof item.change !== 'number' || !Number.isFinite(item.change)
                            ? TEXT.noPrevious
                            : `${item.change > 0 ? '+' : ''}${item.change.toFixed(1)}% ${TEXT.vsPrevious}`}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {data.sections?.map((section) => (
                <section className="report-preview-section" key={section.key}>
                  <h3>{section.title}</h3>
                  {section.text && <p>{section.text}</p>}
                  {section.chart && (
                    <ChartCard title={section.title} ariaLabel={section.title}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={section.chart.data.map((item) => ({
                            label: item.label ?? `${String(item.hour).padStart(2, '0')}:00`,
                            value: item.value ?? item.count ?? item.incidents ?? 0,
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                          <YAxis allowDecimals={false} />
                          <Tooltip />
                          <Bar dataKey="value" fill="#0f766e" />
                        </BarChart>
                      </ResponsiveContainer>
                    </ChartCard>
                  )}
                  {section.tables?.map((table) => <ReportTable table={table} key={table.title} />)}
                </section>
              ))}
            </>
          )}
          {data.notes && <p className="report-paper-notes">{data.notes}</p>}
        </article>
      )}
    </section>
  );
}

export default ReportPreview;
