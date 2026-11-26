import { Link } from 'react-router-dom';
import {
  CAUSE_LABELS,
  INCIDENT_TYPES,
  TEXT,
  VEHICLE_TYPES,
} from '../../constants/dashboard';

const TYPE_LABELS = Object.fromEntries(INCIDENT_TYPES.map(({ value, label }) => [value, label]));
const VEHICLE_LABELS = Object.fromEntries(VEHICLE_TYPES.map(({ value, label }) => [value, label]));
const SEVERITY_LABELS = {
  fatal: TEXT.mapSeverityFatal,
  injury: TEXT.mapSeverityInjury,
  property: TEXT.mapSeverityProperty,
};
const STATUS_LABELS = {
  pending: TEXT.mapStatusPending,
  approved: TEXT.mapStatusApproved,
  dispatched: TEXT.mapStatusDispatched,
  resolved: TEXT.mapStatusResolved,
  rejected: TEXT.mapStatusRejected,
};

function formatTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: 'Asia/Karachi',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function relativeTime(value, now) {
  if (!value) return '';
  const minutes = Math.max(0, Math.floor(((now || Date.now()) - new Date(value).getTime()) / 60000));
  if (minutes < 1) return `1 ${TEXT.mapMin}`;
  if (minutes < 60) return `${minutes} ${TEXT.mapMin}`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} ${TEXT.mapHours}`;
  return `${Math.floor(minutes / 1440)} d`;
}

const capitalize = (value) => (value ? `${value[0].toUpperCase()}${value.slice(1)}` : '—');

function IncidentDetail({ incident, loading, onClose, now = 0, fullPage = false }) {
  if (loading) {
    return (
      <aside className={fullPage ? 'incident-detail-card' : 'map-detail-drawer'}>
        {!fullPage && <button className="drawer-close" type="button" onClick={onClose} aria-label={TEXT.mapDetail}>×</button>}
        <p>{TEXT.loading}</p>
      </aside>
    );
  }
  if (!incident) return null;
  const vehicles = incident.vehicles || [];
  const timeline = incident.statusHistory || [];
  const impact = incident.impact || {};
  const coordinates = incident.location?.coordinates || [];
  return (
    <aside className={fullPage ? 'incident-detail-card' : 'map-detail-drawer'} aria-label={TEXT.mapDetail}>
      {!fullPage && <button className="drawer-close" type="button" onClick={onClose} aria-label={TEXT.mapDetail}>×</button>}
      <p className="eyebrow">{incident.code}</p>
      <h2>{TYPE_LABELS[incident.type] || incident.type}</h2>
      <div className="detail-badges">
        <span className={`severity-badge severity-${incident.severity}`}>{SEVERITY_LABELS[incident.severity]}</span>
        <span className={`status-badge status-${incident.status}`}>{STATUS_LABELS[incident.status] || incident.status}</span>
      </div>
      <dl className="detail-list">
        <dt>{TEXT.mapLocation}</dt><dd>{incident.locationName || incident.roadLabel || '—'}</dd>
        <dt>{TEXT.mapOccurred}</dt><dd>{formatTime(incident.occurredAt)} · {relativeTime(incident.occurredAt, now)} {TEXT.mapTimeAgo}</dd>
        <dt>{TEXT.mapType}</dt><dd>{CAUSE_LABELS[incident.cause] || incident.cause || '—'}</dd>
        <dt>{TEXT.mapVehicles}</dt><dd>{vehicles.length ? vehicles.map((vehicle) => `${vehicle.count} ${VEHICLE_LABELS[vehicle.type] || vehicle.type}`).join(', ') : '—'}</dd>
        <dt>{TEXT.mapCasualties}</dt><dd>{TEXT.mapKilled}: {incident.casualties?.killed || 0}; {TEXT.mapInjured}: {incident.casualties?.injured || 0}</dd>
        {fullPage && (
          <>
            <dt>{TEXT.mapRoad}</dt><dd>{incident.roadLabel || '—'}</dd>
            <dt>{TEXT.mapTaluka}</dt><dd>{incident.talukaName || '—'}</dd>
            <dt>{TEXT.mapWeatherDetail}</dt><dd>{capitalize(incident.weather?.condition)}</dd>
            <dt>{TEXT.mapTemperature}</dt><dd>{incident.weather?.tempC == null ? '—' : `${incident.weather.tempC} °C`}</dd>
            <dt>{TEXT.mapDepartment}</dt><dd>{capitalize(incident.assignedDept)}</dd>
            <dt>{TEXT.mapCoordinates}</dt><dd>{coordinates.length === 2 ? `${coordinates[1]}, ${coordinates[0]}` : '—'}</dd>
            <dt>{TEXT.mapCreated}</dt><dd>{formatTime(incident.createdAt)}</dd>
            <dt>{TEXT.mapUpdated}</dt><dd>{formatTime(incident.updatedAt)}</dd>
          </>
        )}
      </dl>
      <h3>{TEXT.mapImpact}</h3>
      <dl className="detail-list detail-list-compact">
        <dt>{TEXT.mapDelay}</dt><dd>{impact.delayMin ?? 0} {TEXT.mapMin}</dd>
        <dt>{TEXT.mapLanes}</dt><dd>{impact.lanesBlocked ?? 0}</dd>
        <dt>{TEXT.mapCongestion}</dt><dd>{impact.congestionKm ?? 0} {TEXT.mapKm}</dd>
        <dt>{TEXT.mapDuration}</dt><dd>{impact.durationMin ?? 0} {TEXT.mapMin}</dd>
      </dl>
      <h3>{TEXT.mapTimeline}</h3>
      <ol className="status-timeline">
        {timeline.map((entry, index) => (
          <li key={`${entry.status}-${entry.at}-${index}`}>
            <span className="timeline-dot" />
            <span>{STATUS_LABELS[entry.status] || entry.status}</span>
            <time>{formatTime(entry.at)}</time>
          </li>
        ))}
      </ol>
      {!fullPage && <Link className="map-detail-link" to={`/incident/${encodeURIComponent(incident.code)}`}>{TEXT.mapFullDetails}</Link>}
      {!fullPage && <Link className="subscribe-button" to="/alerts">{TEXT.mapSubscribe}</Link>}
    </aside>
  );
}

export default IncidentDetail;
