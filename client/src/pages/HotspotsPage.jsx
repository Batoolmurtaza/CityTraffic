import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getAreas, getDateRange } from '../api/dashboard';
import { downloadHotspotCsv, getHotspotDetail, getHotspotGeo, getHotspotSummary, getHotspots } from '../api/hotspots';
import Header from '../components/header';
import HighlightCards from '../components/hotspots/HighlightCards';
import HotspotsFilterBar from '../components/hotspots/HotspotsFilterBar';
import HotspotsRankingTable from '../components/hotspots/HotspotsRankingTable';
import HotspotsMiniMap from '../components/hotspots/HotspotsMiniMap';
import HotspotDetailDrawer from '../components/hotspots/HotspotDetailDrawer';
import { HOTSPOT_TEXT, TEXT } from '../constants/dashboard';
import { readIncidentFilters, shiftDate } from '../utils/dateRange';

function readFilters(params) {
  return {
    ...readIncidentFilters(params),
    level: params.get('level') || 'segment',
    hourFrom: params.get('hourFrom') === null ? undefined : params.get('hourFrom') === '' ? undefined : Number(params.get('hourFrom')),
    hourTo: params.get('hourTo') === null ? undefined : params.get('hourTo') === '' ? undefined : Number(params.get('hourTo')),
    wF: params.get('wF') == null ? 5 : Number(params.get('wF')),
    wI: params.get('wI') == null ? 3 : Number(params.get('wI')),
    wP: params.get('wP') == null ? 1 : Number(params.get('wP')),
    minIncidents: params.get('minIncidents') == null ? 3 : Number(params.get('minIncidents')),
    q: params.get('q') || '',
    sort: params.get('sort') || 'score',
    order: params.get('order') || 'desc',
    page: params.get('page') ? Number(params.get('page')) : 1,
    pageSize: params.get('pageSize') ? Number(params.get('pageSize')) : 10,
  };
}

function HotspotsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialized, setInitialized] = useState(false);
  const [dateRange, setDateRange] = useState({ min: null, max: null });
  const [areas, setAreas] = useState([]);
  const [filters, setFilters] = useState(readFilters(searchParams));
  const [initialFilters, setInitialFilters] = useState(null);
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 10 });
  const [summary, setSummary] = useState(null);
  const [mapItems, setMapItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [hoveredId, setHoveredId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getDateRange(), getAreas()])
      .then(([range, areaOptions]) => {
        if (!active) return;
        setDateRange(range);
        setAreas(areaOptions);
        const base = readFilters(searchParams);
        if (!base.from && range.max) base.from = shiftDate(range.max, -29);
        if (!base.to && range.max) base.to = range.max;
        setInitialFilters({ ...base, from: range.max ? shiftDate(range.max, -29) : '', to: range.max || '' });
        setFilters(base);
        setInitialized(true);
      })
      .catch(() => { if (active) setError(TEXT.loadError); setInitialized(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value == null || value === '' || (Array.isArray(value) && !value.length)) return;
      if (Array.isArray(value)) params.set(key, value.join(','));
      else params.set(key, String(value));
    });
    setSearchParams(params, { replace: true });
  }, [filters, setSearchParams]);

  const fetchData = useCallback((values, signal) => {
    setLoading(true);
    setError('');
    Promise.all([getHotspots(values, { signal }), getHotspotSummary(values, { signal }), getHotspotGeo(values, { signal })])
      .then(([list, highlights, geo]) => {
        setData(list);
        setSummary(highlights);
        setMapItems(geo);
        setSelected((current) => current ? list.items.find((item) => item.id === current.id) || list.items[0] || null : list.items[0] || null);
      })
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') setError(HOTSPOT_TEXT.tableError);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!initialized) return undefined;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => fetchData(filters, controller.signal), 300);
    return () => { window.clearTimeout(timeoutId); controller.abort(); };
  }, [filters, initialized, retry, fetchData]);

  useEffect(() => {
    if (!selected) { setDetail(null); return undefined; }
    const controller = new AbortController();
    setDetail(null);
    getHotspotDetail(filters.level, selected.id, filters, { signal: controller.signal })
      .then(setDetail)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') setDetail(null);
      });
    return () => controller.abort();
  }, [selected?.id, filters.level, filters.from, filters.to, filters.severity, filters.type, filters.areaId, filters.weather, filters.vehicle, filters.hourFrom, filters.hourTo, filters.wF, filters.wI, filters.wP]);

  const updateFilters = (next) => setFilters((current) => ({ ...current, ...next, page: next.page ?? 1 }));
  const chooseFromHighlights = (id) => {
    const match = data.items.find((item) => item.id === id);
    if (match) setSelected(match);
  };

  return (
    <>
      <Header />
      <main className="hotspots-page">
        <div className="page-heading"><div><p className="eyebrow">{TEXT.cityName}</p><h1>{HOTSPOT_TEXT.title}</h1><p className="page-subtitle">{HOTSPOT_TEXT.subtitle}</p></div></div>
        {initialized && (
          <HotspotsFilterBar
            filters={filters}
            areas={areas}
            dateRange={dateRange}
            initialFilters={initialFilters}
            onChange={updateFilters}
            onReset={() => setFilters(initialFilters)}
          />
        )}
        <HighlightCards summary={summary} onSelect={chooseFromHighlights} />
        <div className="hotspot-layout">
          <HotspotsRankingTable
            data={data}
            loading={loading}
            error={error}
            selectedId={selected?.id}
            hoveredId={hoveredId}
            onHover={setHoveredId}
            onSelect={setSelected}
            onSort={(nextOrder, nextSort) => setFilters((current) => ({ ...current, sort: nextSort, order: nextOrder, page: 1 }))}
            sort={filters.sort}
            order={filters.order}
            onPage={(page) => setFilters((current) => ({ ...current, page }))}
            onSearch={(q) => setFilters((current) => ({ ...current, q, page: 1 }))}
            q={filters.q}
            onCsv={() => downloadHotspotCsv(filters)}
          />
          <HotspotsMiniMap items={mapItems} hoveredId={hoveredId} selected={selected} onHover={setHoveredId} onSelect={setSelected} />
        </div>
        <details className="score-explanation">
          <summary>{HOTSPOT_TEXT.howScore}</summary>
          <p>{HOTSPOT_TEXT.formula}. Weights: fatal {filters.wF}, injury {filters.wI}, property {filters.wP}. Each hotspot is scaled against the highest risk in the filtered result: score = round(risk / highest risk x 100). Levels: 75+ Critical (#B42318), 50-74 High (#C2410C), 25-49 Medium (#8A6500), below 25 Low (#5B6B78).</p>
        </details>
        {selected && <HotspotDetailDrawer detail={detail} selected={selected} level={filters.level} onClose={() => setSelected(null)} />}
      </main>
    </>
  );
}

export default HotspotsPage;
