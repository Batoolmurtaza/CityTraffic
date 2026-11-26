import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CAUSE_LABELS, CHART_COLORS, HOTSPOT_TEXT, VEHICLE_TYPES } from '../../constants/dashboard';

const VEHICLE_LABELS = Object.fromEntries(VEHICLE_TYPES.map((item) => [item.value, item.label]));

function formatTime(value) {
  return new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function HotspotDetailDrawer({ detail, selected, level, onClose }) {
  if (!selected) return null;
  const summary = detail?.summary || selected;
  const causeData = (detail?.byCause || []).map((item) => ({ ...item, label: CAUSE_LABELS[item.cause] || item.cause }));
  const vehicleData = (detail?.byVehicle || []).map((item) => ({ ...item, label: VEHICLE_LABELS[item.type] || item.type }));
  const weekData = (detail?.weekly || []).map((item) => ({ ...item, label: item.weekStart ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', month: 'short', day: 'numeric' }).format(new Date(item.weekStart)) : '' }));
  return (
    <aside className="hotspot-drawer" aria-label="Hotspot detail">
      <div className="drawer-header">
        <div>
          <span className="level-badge">{level}</span>
          <h2>{summary.label}</h2>
          <p>{summary.level_label} · Risk score {summary.score}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close detail">×</button>
      </div>
      <div className="detail-stats">
        <div><span>Incidents</span><strong>{summary.incidents}</strong></div>
        <div><span>Killed</span><strong>{summary.killed}</strong></div>
        <div><span>Injured</span><strong>{summary.injured}</strong></div>
        <div><span>Trend</span><strong>{summary.trendPct == null ? 'New' : `${summary.trendPct}%`}</strong></div>
      </div>
      {!detail ? <p className="drawer-loading">{HOTSPOT_TEXT.detailLoading}</p> : (
        <>
          <section className="drawer-chart">
            <h3>Risk by hour</h3>
            <div className="drawer-chart-inner">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={detail.byHour}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
                  <XAxis dataKey="hour" tickFormatter={(hour) => `${hour}:00`} />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="risk" fill={CHART_COLORS.primary} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className="drawer-chart">
            <h3>Weekday pattern</h3>
            <div className="drawer-chart-inner">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={detail.byWeekday}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
                  <XAxis dataKey="day" /><YAxis allowDecimals={false} /><Tooltip />
                  <Bar dataKey="count" fill={CHART_COLORS.primary} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className="drawer-chart">
            <h3>Top causes</h3>
            <div className="drawer-chart-inner">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={causeData} layout="vertical">
                  <XAxis type="number" allowDecimals={false} /><YAxis type="category" dataKey="label" width={110} /><Tooltip />
                  <Bar dataKey="count" fill={CHART_COLORS.primary} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className="drawer-chart">
            <h3>Vehicles involved</h3>
            <div className="drawer-chart-inner">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vehicleData}>
                  <XAxis dataKey="label" /><YAxis allowDecimals={false} /><Tooltip />
                  <Bar dataKey="count" fill={CHART_COLORS.accent} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className="drawer-chart">
            <h3>12-week trend</h3>
            <div className="drawer-chart-inner">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weekData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} /><XAxis dataKey="label" /><YAxis /><Tooltip />
                  <Line type="monotone" dataKey="risk" stroke={CHART_COLORS.accent} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section>
            <h3>{HOTSPOT_TEXT.latestIncidents}</h3>
            <ul className="latest-list">
              {detail.recent.map((incident) => (
                <li key={incident.code}>
                  <Link to={`/incident/${encodeURIComponent(incident.code)}`}><strong>{incident.code}</strong><span>{incident.locationName}</span><time>{formatTime(incident.occurredAt)}</time></Link>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3>{HOTSPOT_TEXT.suggestions}</h3>
            <p className="suggestions-note">{HOTSPOT_TEXT.suggestionsNote}</p>
            <div className="suggestion-list">
              {detail.insights.map((insight, index) => (
                <article key={`${insight.title}-${index}`} className={`suggestion-card priority-${insight.priority.toLowerCase()}`}>
                  <div><strong>{insight.title}</strong><span>{insight.priority}</span></div>
                  <p>{insight.reason}</p>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
      <button type="button" className="subscribe-button" disabled>{HOTSPOT_TEXT.subscribe}</button>
    </aside>
  );
}

export default HotspotDetailDrawer;
