import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Circle, MapContainer, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import {
  getAreas,
  getDateRange,
  getIncidentDetail,
  getMapHeatmap,
  getMapHotspots,
  getMapIncidents,
  getMapLive,
  getMapSummary,
  getNearbyIncidents,
} from '../api/dashboard';
import FilterBar from '../components/FilterBar';
import Header from '../components/header';
import KpiCard from '../components/KpiCard';
import {
  ClusterLayer,
  HeatLayer,
  IncidentMarkers,
  MapActions,
  MapEvents,
  TalukaBoundaries,
} from '../components/map/MapLayers';
import IncidentDetail from '../components/map/IncidentDetail';
import {
  INCIDENT_TYPES,
  SEVERITIES,
  TEXT,
} from '../constants/dashboard';
import { dateString, readIncidentFilters, shiftDate } from '../utils/dateRange';

const CENTER = [25.396, 68.3578];
const MAP_BOUNDS = [[25.08, 68.08], [25.72, 68.68]];
const INITIAL_FILTERS = {
  from: '',
  to: '',
  severity: [],
  type: '',
  areaId: '',
  weather: '',
  vehicle: '',
};
const SEVERITY_ORDER = { fatal: 0, injury: 1, property: 2 };
const SEVERITY_LABELS = {
  fatal: TEXT.mapSeverityFatal,
  injury: TEXT.mapSeverityInjury,
  property: TEXT.mapSeverityProperty,
};
const TYPE_LABELS = Object.fromEntries(INCIDENT_TYPES.map(({ value, label }) => [value, label]));

function toFeature(incident) {
  return {
    type: 'Feature',
    geometry: incident.location,
    properties: incident,
  };
}

function formatTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: 'Asia/Karachi',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function presetRange(preset, dateRange, live) {
  const max = live ? dateString(new Date()) : dateRange.max;
  if (!max) return { ...INITIAL_FILTERS };
  if (preset === 'all') return { ...INITIAL_FILTERS, from: dateRange.min || '', to: max };
  if (preset === '24h') {
    const end = live ? new Date() : new Date(`${shiftDate(max, 1)}T00:00:00.000+05:00`);
    const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
    return { ...INITIAL_FILTERS, from: start.toISOString(), to: end.toISOString() };
  }
  const days = preset === '7d' ? 7 : 30;
  return { ...INITIAL_FILTERS, from: shiftDate(max, -(days - 1)), to: max };
}

function formatNumber(value, digits = 0) {
  return Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: digits });
}

function featureTime(feature) {
  return new Date(feature.properties.occurredAt || 0).getTime();
}

function FilterPanel({ filters, areas, initialFilters, onChange, onReset, preset, setPreset, live }) {
  const presets = [
    ['24h', TEXT.mapLast24],
    ['7d', TEXT.map7Days],
    ['30d', TEXT.map30Days],
    ['all', TEXT.mapAllData],
  ];
  return (
    <div className="map-filter-content">
      <div className="map-presets" aria-label={TEXT.mapFilters}>
        {presets.map(([value, label]) => (
          <button
            type="button"
            className={preset === value ? 'selected' : ''}
            key={value}
            onClick={() => setPreset(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <FilterBar
        filters={filters}
        areas={areas}
        onChange={(next) => {
          onChange(next);
          setPreset('');
        }}
        onReset={() => {
          onReset(initialFilters);
          setPreset('');
        }}
      />
      <span className="map-live-note">{live ? TEXT.mapLive : ''}</span>
    </div>
  );
}

function HotspotsPanel({ hotspots, selectedRoad, onChoose }) {
  return (
    <section className="map-side-card map-hotspots">
      <h2>{TEXT.mapHotspots}</h2>
      {hotspots.length ? (
        <ol>
          {hotspots.map((road) => (
            <li key={String(road.roadId)}>
              <button
                type="button"
                className={String(selectedRoad) === String(road.roadId) ? 'active' : ''}
                onClick={() => onChoose(road)}
              >
                <span className="hotspot-name">{road.label || TEXT.mapLocation}</span>
                <span className="hotspot-meta">{road.incidents} · {road.score}%</span>
                <span className="hotspot-bar"><span style={{ width: `${road.score}%` }} /></span>
              </button>
            </li>
          ))}
        </ol>
      ) : <p className="map-muted">{TEXT.noData}</p>}
    </section>
  );
}

function MapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const actionRef = useRef(null);
  const selectedCodeRef = useRef('');
  const bootstrapRef = useRef({ searchParams, preset: searchParams.get('preset') || '30d', live: searchParams.get('live') !== 'false' });
  const pollTimeRef = useRef(null);
  const bboxRef = useRef('');
  const toastClearRef = useRef(null);
  const pulseClearRef = useRef(null);
  const [initialized, setInitialized] = useState(false);
  const [filters, setFilters] = useState(readIncidentFilters(searchParams));
  const [dateRange, setDateRange] = useState({ min: null, max: null });
  const [areas, setAreas] = useState([]);
  const [filtersError, setFiltersError] = useState('');
  const [preset, setPreset] = useState(
    searchParams.get('preset')
      || (['from', 'to', 'severity', 'type', 'areaId', 'weather', 'vehicle'].some((key) => searchParams.has(key)) ? '' : '30d'),
  );
  const [live, setLive] = useState(searchParams.get('live') !== 'false');
  const [features, setFeatures] = useState([]);
  const [bbox, setBbox] = useState('');
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [summary, setSummary] = useState(null);
  const [hotspots, setHotspots] = useState([]);
  const [selectedRoad, setSelectedRoad] = useState('');
  const [layer, setLayer] = useState('markers');
  const [heatPoints, setHeatPoints] = useState([]);
  const [showBoundaries, setShowBoundaries] = useState(false);
  const [boundaryAreas, setBoundaryAreas] = useState([]);
  const [selectedCode, setSelectedCode] = useState('');
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [newCodes, setNewCodes] = useState(new Set());
  const [toast, setToast] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [clock, setClock] = useState(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [view, setView] = useState('map');
  const [sort, setSort] = useState('time');
  const [nearMe, setNearMe] = useState(null);
  const [nearbyRadius, setNearbyRadius] = useState(1000);
  const [nearby, setNearby] = useState([]);
  const [nearbyError, setNearbyError] = useState('');
  const [contextPoint, setContextPoint] = useState(null);
  const [mobileSheet, setMobileSheet] = useState('');

  const changeFilters = useCallback((next) => setFilters(next), []);

  useEffect(() => {
    let active = true;
    Promise.all([getDateRange(), getAreas()])
      .then(([range, areaOptions]) => {
        if (!active) return;
        const { searchParams: initialParams, preset: initialPreset, live: initialLive } = bootstrapRef.current;
        const queryHasFilters = ['from', 'to', 'severity', 'type', 'areaId', 'weather', 'vehicle']
          .some((key) => initialParams.has(key));
        if (!queryHasFilters) {
          const defaultFilters = presetRange(initialPreset, range, initialLive);
          setFilters(defaultFilters);
          setPreset(initialPreset);
        }
        setDateRange(range);
        setAreas(areaOptions);
        pollTimeRef.current = new Date().toISOString();
        setInitialized(true);
      })
      .catch(() => {
        if (active) setFiltersError(TEXT.loadError);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!initialized) return;
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (Array.isArray(value) ? value.length : value) {
        params.set(key, Array.isArray(value) ? value.join(',') : value);
      }
    });
    if (preset) params.set('preset', preset);
    if (!live) params.set('live', 'false');
    setSearchParams(params, { replace: true });
  }, [filters, initialized, live, preset, setSearchParams]);

  const loadViewport = useCallback((bounds) => setBbox(bounds), []);

  useEffect(() => {
    bboxRef.current = bbox;
  }, [bbox]);

  useEffect(() => {
    if (!initialized || !bbox) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      getMapIncidents(filters, bbox, { signal: controller.signal })
        .then((result) => {
          const next = result.features.filter((feature) => feature.geometry?.coordinates?.length === 2);
          setFeatures(next);
          setTotal(result.total);
        })
        .catch((requestError) => {
          if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
            setError(TEXT.loadError);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [bbox, filters, initialized, retry]);

  useEffect(() => {
    if (!initialized) return undefined;
    const controller = new AbortController();
    Promise.all([
      getMapSummary(filters, { signal: controller.signal }),
      getMapHotspots(filters, { signal: controller.signal }),
    ]).then(([nextSummary, roads]) => {
      setSummary(nextSummary);
      setHotspots(roads);
    }).catch((requestError) => {
      if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') setError(TEXT.loadError);
    });
    return () => controller.abort();
  }, [filters, initialized, retry]);

  useEffect(() => {
    if (!initialized || layer !== 'heat') return undefined;
    const controller = new AbortController();
    getMapHeatmap(filters, { signal: controller.signal })
      .then(setHeatPoints)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') setError(TEXT.loadError);
      });
    return () => controller.abort();
  }, [filters, initialized, layer]);

  useEffect(() => {
    if (!showBoundaries || boundaryAreas.length) return undefined;
    const controller = new AbortController();
    getAreas({ withGeometry: true, signal: controller.signal })
      .then(setBoundaryAreas)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') setError(TEXT.loadError);
      });
    return () => controller.abort();
  }, [boundaryAreas.length, showBoundaries]);

  useEffect(() => {
    if (!selectedCode) return undefined;
    const controller = new AbortController();
    getIncidentDetail(selectedCode, { signal: controller.signal })
      .then(setSelectedIncident)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setSelectedIncident(null);
          setError(TEXT.loadError);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [selectedCode]);

  useEffect(() => {
    if (!nearMe) return undefined;
    const controller = new AbortController();
    getNearbyIncidents(filters, nearMe, nearbyRadius, { signal: controller.signal })
      .then(setNearby)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setNearbyError(TEXT.loadError);
        }
      });
    return () => controller.abort();
  }, [filters, nearMe, nearbyRadius]);

  useEffect(() => {
    if (!live || !initialized) return undefined;
    let active = true;
    let polling = false;
    const poll = async () => {
      if (!active || polling || document.visibilityState === 'hidden') return;
      polling = true;
      try {
        const result = await getMapLive(filters, pollTimeRef.current);
        if (!active) return;
        pollTimeRef.current = result.serverTime;
        setLastUpdated(result.serverTime);
        setReconnecting(false);
        const currentBbox = bboxRef.current;
        const [west, south, east, north] = currentBbox ? currentBbox.split(',').map(Number) : [];
        const incoming = result.incidents
          .filter((incident) => incident.location?.coordinates?.length === 2)
          .filter((incident) => currentBbox && (
            incident.location.coordinates[0] >= west && incident.location.coordinates[0] <= east
            && incident.location.coordinates[1] >= south && incident.location.coordinates[1] <= north
          ));
        if (!incoming.length) return;
        const added = [];
        setFeatures((current) => {
          const byCode = new Map(current.map((feature) => [feature.properties.code, feature]));
          incoming.forEach((incident) => {
            const previous = byCode.get(incident.code);
            if (!previous) {
              byCode.set(incident.code, toFeature(incident));
              added.push(incident);
            } else if (previous.properties.updatedAt !== incident.updatedAt) {
              byCode.set(incident.code, {
                ...previous,
                properties: { ...previous.properties, ...incident },
              });
            }
          });
          return [...byCode.values()]
            .sort((a, b) => featureTime(b) - featureTime(a))
            .slice(0, 2000);
        });
        if (added.length) {
          setTotal((current) => current + added.length);
          const codes = new Set(added.map((incident) => incident.code));
          setNewCodes((current) => new Set([...current, ...codes]));
          window.clearTimeout(pulseClearRef.current);
          pulseClearRef.current = window.setTimeout(() => {
            setNewCodes((current) => new Set([...current].filter((code) => !codes.has(code))));
          }, 3500);
          setToast({ incident: added[0], count: added.length });
          window.clearTimeout(toastClearRef.current);
          toastClearRef.current = window.setTimeout(() => setToast(null), 5000);
          getMapSummary(filters).then(setSummary).catch(() => setError(TEXT.loadError));
        }
      } catch (requestError) {
        if (active && requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setReconnecting(true);
        }
      } finally {
        polling = false;
      }
    };
    const timer = window.setInterval(poll, 15000);
    poll();
    document.addEventListener('visibilitychange', poll);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
      window.clearTimeout(toastClearRef.current);
      window.clearTimeout(pulseClearRef.current);
    };
  }, [filters, initialized, live]);

  const selectIncident = useCallback((code) => {
    if (selectedCodeRef.current !== code) {
      selectedCodeRef.current = code;
      setSelectedIncident(null);
      setDetailLoading(true);
    }
    setSelectedCode(code);
  }, [setSelectedCode, setSelectedIncident, setDetailLoading]);

  const selectPreset = (value) => {
    setPreset(value);
    setFilters(presetRange(value, dateRange, live));
  };

  const resetFilters = useCallback(() => {
    setPreset('30d');
    setFilters({ ...presetRange('30d', dateRange, live) });
  }, [dateRange, live]);

  const toggleLive = () => {
    const next = !live;
    setLive(next);
    if (preset) {
      const range = presetRange(preset, dateRange, next);
      setFilters((current) => ({ ...current, from: range.from, to: range.to }));
    }
  };

  const locate = () => {
    setNearbyError('');
    if (!navigator.geolocation) {
      setNearbyError(TEXT.mapLocationUnavailable);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const location = { lat: coords.latitude, lng: coords.longitude };
        setNearMe(location);
        actionRef.current?.flyTo(location.lat, location.lng, 16);
      },
      (errorInfo) => setNearbyError(errorInfo.code === errorInfo.PERMISSION_DENIED
        ? TEXT.mapPermissionDenied : TEXT.mapLocationUnavailable),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const sortedFeatures = useMemo(() => [...features].sort((a, b) => {
    if (sort === 'severity') {
      return SEVERITY_ORDER[a.properties.severity] - SEVERITY_ORDER[b.properties.severity]
        || featureTime(b) - featureTime(a);
    }
    return featureTime(b) - featureTime(a);
  }), [features, sort]);

  const requestFullscreen = () => {
    const container = actionRef.current?.getContainer();
    if (!container) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else container.requestFullscreen?.();
  };

  return (
    <>
      <Header />
      <main className="map-page">
        <div className="map-page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{TEXT.mapTitle}</h1>
            <p>{TEXT.mapSubtitle}</p>
          </div>
          <div className="map-heading-actions">
            <button type="button" className={`map-live-toggle ${live ? 'enabled' : ''}`} onClick={toggleLive}>
              <span className="live-dot" /> {TEXT.mapLive}
            </button>
            {live && (
              <span className={`map-live-state ${reconnecting ? 'reconnecting' : ''}`}>
                {reconnecting ? TEXT.mapReconnecting : `${TEXT.mapUpdated} ${lastUpdated ? `${Math.max(0, Math.floor((clock - new Date(lastUpdated).getTime()) / 1000))} ${TEXT.mapSecondsAgo}` : '—'}`}
              </span>
            )}
          </div>
        </div>

        <section className="map-kpi-strip" aria-label={TEXT.keyMetrics}>
          {[
            [TEXT.incidents, summary ? formatNumber(summary.incidents) : '—'],
            [TEXT.mapFatalities, summary ? formatNumber(summary.killed) : '—'],
            [TEXT.mapInjuries, summary ? formatNumber(summary.injured) : '—'],
            [TEXT.mapResponse, summary ? formatNumber(summary.avgResponseMin, 1) : '—', TEXT.mapMin],
          ].map(([label, value, suffix]) => (
            <KpiCard
              key={label}
              className="map-kpi-card"
              title={label}
              value={value}
              suffix={suffix}
              hideChange
            />
          ))}
        </section>

        <div className="map-mobile-actions">
          <button type="button" onClick={() => setMobileSheet(mobileSheet === 'filters' ? '' : 'filters')}>{TEXT.mapOpenFilters}</button>
          <button type="button" onClick={() => setMobileSheet(mobileSheet === 'hotspots' ? '' : 'hotspots')}>{TEXT.mapOpenHotspots}</button>
        </div>

        <div className="map-workspace">
          <aside className={`map-filter-panel ${mobileSheet === 'filters' ? 'mobile-open' : ''}`}>
            <h2>{TEXT.mapFilters}</h2>
            {!initialized && !filtersError ? <p>{TEXT.loading}</p> : (
              <FilterPanel
                filters={filters}
                areas={areas}
                initialFilters={INITIAL_FILTERS}
                onChange={changeFilters}
                onReset={resetFilters}
                preset={preset}
                setPreset={selectPreset}
                live={live}
              />
            )}
          </aside>

          <section className="map-centre-column" aria-label={TEXT.mapTitle}>
            {filtersError && (
              <div className="error-state" aria-live="polite">
                <span>{filtersError}</span>
                <button type="button" onClick={() => window.location.reload()}>{TEXT.retry}</button>
              </div>
            )}
            {error && <div className="map-error" aria-live="polite">{error}<button type="button" onClick={() => setRetry((value) => value + 1)}>{TEXT.mapRetry}</button></div>}
            <div className="map-toolbar">
              <div className="map-layer-controls" aria-label={TEXT.mapLayers}>
                {[
                  ['markers', TEXT.mapMarkers],
                  ['clusters', TEXT.mapClusters],
                  ['heat', TEXT.mapHeatmap],
                ].map(([value, label]) => (
                  <button type="button" className={layer === value ? 'active' : ''} key={value} onClick={() => setLayer(value)}>{label}</button>
                ))}
                <label className="boundary-toggle">
                  <input type="checkbox" checked={showBoundaries} onChange={(event) => setShowBoundaries(event.target.checked)} />
                  {TEXT.mapTalukas}
                </label>
              </div>
              <div className="map-toolbar-right">
                <span className="map-count" aria-live="polite">
                  {loading && <i className="loading-dot" />}
                  {TEXT.mapShowing} {features.length} {TEXT.mapOf} {total}{total > 2000 ? ` - ${TEXT.mapZoomForMore}` : ''}
                </span>
                <button type="button" onClick={() => setView('map')} className={view === 'map' ? 'active' : ''}>{TEXT.mapViewMap}</button>
                <button type="button" onClick={() => setView('list')} className={view === 'list' ? 'active' : ''}>{TEXT.mapViewList}</button>
              </div>
            </div>

            <div className="map-stage">
              {view === 'map' ? (
                <MapContainer
                  center={CENTER}
                  zoom={12}
                  minZoom={10}
                  maxZoom={19}
                  maxBounds={MAP_BOUNDS}
                  maxBoundsViscosity={0.9}
                  zoomControl={false}
                  className="leaflet-map"
                >
                  <TileLayer
                    attribution={TEXT.mapOsmAttribution}
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapEvents onBounds={loadViewport} onContextMenu={setContextPoint} />
                  <MapActions actionRef={actionRef} />
                  {layer === 'markers' && <IncidentMarkers features={features} newCodes={newCodes} onSelect={selectIncident} />}
                  {layer === 'clusters' && <ClusterLayer features={features} onSelect={selectIncident} />}
                  {layer === 'heat' && <HeatLayer points={heatPoints} />}
                  {showBoundaries && <TalukaBoundaries areas={boundaryAreas} />}
                  {nearMe && <Circle center={[nearMe.lat, nearMe.lng]} radius={nearbyRadius} pathOptions={{ color: '#0F766E', fillOpacity: 0.08 }} />}
                </MapContainer>
              ) : (
                <section className="map-list-view" aria-label={TEXT.mapViewList}>
                  <label>
                    <span>{TEXT.mapSort}</span>
                    <select value={sort} onChange={(event) => setSort(event.target.value)}>
                      <option value="time">{TEXT.mapSortTime}</option>
                      <option value="severity">{TEXT.mapSortSeverity}</option>
                    </select>
                  </label>
                  {sortedFeatures.length ? (
                    <ul>
                      {sortedFeatures.map((feature) => (
                        <li key={feature.properties.code}>
                          <button type="button" onClick={() => {
                            selectIncident(feature.properties.code);
                            actionRef.current?.flyTo(feature.geometry.coordinates[1], feature.geometry.coordinates[0]);
                          }}>
                            <strong>{feature.properties.code}</strong>
                            <span>{TYPE_LABELS[feature.properties.type]} · {SEVERITY_LABELS[feature.properties.severity]}</span>
                            <span>{feature.properties.locationName || '—'}</span>
                            <time>{formatTime(feature.properties.occurredAt)}</time>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p>{TEXT.mapNoIncidents}</p>}
                </section>
              )}
              {view === 'map' && (
                <>
                  <div className="map-zoom-controls" aria-label={TEXT.mapLayers}>
                    <button type="button" onClick={() => actionRef.current?.zoomIn()} aria-label={TEXT.mapZoomIn}>+</button>
                    <button type="button" onClick={() => actionRef.current?.zoomOut()} aria-label={TEXT.mapZoomOut}>−</button>
                    <button type="button" onClick={requestFullscreen} aria-label={TEXT.mapFullscreen}>⛶</button>
                  </div>
                  <button className="map-locate" type="button" onClick={locate}>{TEXT.mapNearby}</button>
                  {contextPoint && (
                    <div className="map-report-menu">
                      <p aria-live="polite">{TEXT.mapReportingUnavailable}</p>
                    </div>
                  )}
                  {loading && <span className="map-loading-indicator" aria-live="polite">{TEXT.loading}</span>}
                </>
              )}
            </div>

            {nearMe && (
              <section className="nearby-panel">
                <div className="nearby-heading">
                  <h2>{TEXT.mapNearby}</h2>
                  <label>{TEXT.mapRadius}
                    <select value={nearbyRadius} onChange={(event) => setNearbyRadius(Number(event.target.value))}>
                      <option value={500}>{TEXT.map500m}</option>
                      <option value={1000}>{TEXT.map1km}</option>
                      <option value={2000}>{TEXT.map2km}</option>
                    </select>
                  </label>
                  <button type="button" onClick={() => { setNearMe(null); setNearby([]); }}>{TEXT.reset}</button>
                </div>
                {nearbyError && <p aria-live="polite">{nearbyError}</p>}
                {nearby.length ? (
                  <ul>{nearby.map((incident) => (
                    <li key={incident.code}>
                      <button type="button" onClick={() => selectIncident(incident.code)}>
                        <strong>{incident.code}</strong> · {incident.locationName || incident.type} · {formatNumber(incident.distM)} {TEXT.mapMeters}
                      </button>
                    </li>
                  ))}</ul>
                ) : <p>{TEXT.mapEmptyNearby}</p>}
              </section>
            )}

            <div className="map-legend" aria-label={TEXT.mapLegend}>
              <strong>{TEXT.mapLegend}</strong>
              {SEVERITIES.map(({ value, label }) => (
                <span key={value}><i className={`legend-shape legend-${value}`} />{label}</span>
              ))}
              {INCIDENT_TYPES.map(({ value, label }) => (
                <span key={value}><i className="legend-type-glyph">{({
                  crash: TEXT.mapCrashGlyph,
                  breakdown: TEXT.mapBreakdownGlyph,
                  closure: TEXT.mapClosureGlyph,
                  waterlogging: TEXT.mapWaterloggingGlyph,
                  stray_animal: TEXT.mapAnimalGlyph,
                })[value]}</i>{label}</span>
              ))}
            </div>
          </section>

          <aside className={`map-right-panel ${mobileSheet === 'hotspots' ? 'mobile-open' : ''}`}>
            <HotspotsPanel
              hotspots={hotspots}
              selectedRoad={selectedRoad}
              onChoose={(road) => {
                setSelectedRoad(String(road.roadId));
                if (Number.isFinite(road.lat) && Number.isFinite(road.lng)) actionRef.current?.flyTo(road.lat, road.lng, 16);
              }}
            />
            {nearMe && nearby.length > 0 && (
              <section className="map-side-card nearby-list">
                <h2>{TEXT.mapNearby} · {nearby.length}</h2>
                <ul>{nearby.map((incident) => (
                  <li key={incident.code}>
                    <button type="button" onClick={() => selectIncident(incident.code)}>
                      {incident.code} · {incident.locationName || incident.type}
                    </button>
                  </li>
                ))}</ul>
              </section>
            )}
          </aside>

          <IncidentDetail
            incident={selectedIncident}
            loading={detailLoading}
            now={clock}
            onClose={() => {
              setSelectedCode('');
              selectedCodeRef.current = '';
              setSelectedIncident(null);
              setDetailLoading(false);
            }}
          />
        </div>

        {toast && (
          <div className="map-toast" aria-live="polite">
            <strong>{TEXT.mapNewIncident}</strong>
            <span>{TYPE_LABELS[toast.incident.type] || toast.incident.type} {TEXT.mapOn} {toast.incident.locationName || TEXT.mapLocation}</span>
            {toast.count > 1 && <span>+{toast.count - 1} {TEXT.mapMore}</span>}
          </div>
        )}
        {error && features.length === 0 && (
          <div className="map-empty-state">
            <p>{error}</p><button type="button" onClick={() => setRetry((value) => value + 1)}>{TEXT.mapRetry}</button>
          </div>
        )}
        {!error && !loading && initialized && features.length === 0 && (
          <div className="map-empty-state">
            <p>{TEXT.mapNoIncidents}</p><button type="button" onClick={resetFilters}>{TEXT.mapClearFilters}</button>
          </div>
        )}
      </main>
    </>
  );
}

export default MapPage;
