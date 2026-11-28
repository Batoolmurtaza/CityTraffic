import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getAreas, getDashboard, getDateRange } from '../api/dashboard';
import ChartCard from '../components/ChartCard';
import FilterBar from '../components/FilterBar';
import Header from '../components/header';
import KpiCard from '../components/KpiCard';
import { CHART_COLORS, CAUSE_LABELS, TEXT, WEEKDAYS } from '../constants/dashboard';
import { shiftDate } from '../utils/dateRange';

function formatNumber(value, digits = 0) {
  return Number(value || 0).toLocaleString('en-US', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

function Dashboard() {
  const [initializing, setInitializing] = useState(true);
  const [filters, setFilters] = useState(null);
  const [initialFilters, setInitialFilters] = useState(null);
  const [areas, setAreas] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [bootstrapRetry, setBootstrapRetry] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getDateRange(), getAreas()])
      .then(([dateRange, areaOptions]) => {
        if (!active) return;
        let initial;
        if (!dateRange.max) {
          initial = { from: '', to: '', severity: [], type: '', areaId: '', weather: '', vehicle: '' };
        } else {
          initial = {
            from: shiftDate(dateRange.max, -29),
            to: dateRange.max,
            severity: [],
            type: '',
            areaId: '',
            weather: '',
            vehicle: '',
          };
        }
        setInitialFilters(initial);
        setFilters(initial);
        setAreas(areaOptions);
      })
      .catch(() => {
        if (active) setError(TEXT.loadError);
      })
      .finally(() => {
        if (active) setInitializing(false);
      });

    return () => {
      active = false;
    };
  }, [bootstrapRetry]);

  const fetchDashboard = useCallback((filterValues, signal) => {
    setLoading(true);
    setError('');
    getDashboard(filterValues, { signal })
      .then(setData)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setError(TEXT.loadError);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (initializing || !filters) return undefined;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      fetchDashboard(filters, controller.signal);
    }, 300);
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [filters, fetchDashboard, initializing, retry]);

  const retryRequest = () => {
    if (!filters) {
      setInitializing(true);
      setBootstrapRetry((value) => value + 1);
      return;
    }
    setRetry((value) => value + 1);
  };

  const updateFilters = (nextFilters) => setFilters(nextFilters);
  const kpis = data?.kpis;
  const empty = data && kpis?.current.incidents === 0;
  const causeData = (data?.byCause || []).map((item) => ({
    ...item,
    label: CAUSE_LABELS[item.cause] || item.cause,
  }));
  const monthlyData = (data?.monthly || []).map((item) => ({
    ...item,
    isMonsoon: ['07', '08', '09'].includes(item.month.slice(5, 7)),
  }));

  return (
    <>
      <Header />
      <main className="dashboard-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">{TEXT.cityName}</p>
            <h1>{TEXT.pageTitle}</h1>
            <p className="page-subtitle">{TEXT.pageSubtitle}</p>
          </div>
        </div>

        {!initializing && filters && (
          <FilterBar
            filters={filters}
            areas={areas}
            onChange={updateFilters}
            onReset={() => setFilters({ ...initialFilters })}
          />
        )}

        {error && (
          <div className="error-state" aria-live="polite">
            <span>{error}</span>
            <button type="button" onClick={retryRequest}>{TEXT.retry}</button>
          </div>
        )}

        {(initializing || loading || !data) && !error ? (
          <div className="dashboard-skeleton" aria-label={TEXT.loading}>
            <div className="kpi-grid">
              {Array.from({ length: 4 }, (_, index) => <div className="skeleton kpi-skeleton" key={index} />)}
            </div>
            <div className="chart-grid">
              {Array.from({ length: 4 }, (_, index) => <div className="skeleton chart-skeleton" key={index} />)}
            </div>
          </div>
        ) : data && (
          <>
            <section className="kpi-grid" aria-label={TEXT.keyMetrics}>
              <KpiCard
                title={TEXT.incidents}
                value={formatNumber(kpis.current.incidents)}
                currentValue={kpis.current.incidents}
                previousValue={kpis.previous.incidents}
                lowerIsBetter
              />
              <KpiCard
                title={TEXT.fatalitiesInjuries}
                value={`${formatNumber(kpis.current.killed)} / ${formatNumber(kpis.current.injured)}`}
                currentValue={kpis.current.killed + kpis.current.injured}
                previousValue={kpis.previous.killed + kpis.previous.injured}
                lowerIsBetter
              />
              <KpiCard
                title={TEXT.responseTime}
                value={formatNumber(kpis.current.avgResponseMin, 1)}
                suffix={TEXT.minutes}
                currentValue={kpis.current.avgResponseMin}
                previousValue={kpis.previous.avgResponseMin}
                lowerIsBetter
              />
              <KpiCard
                title={TEXT.averageDelay}
                value={formatNumber(kpis.current.avgDelayMin, 1)}
                suffix={TEXT.minutes}
                currentValue={kpis.current.avgDelayMin}
                previousValue={kpis.previous.avgDelayMin}
                lowerIsBetter
              />
            </section>

            {empty && (
              <div className="empty-state" aria-live="polite">
                <h2>{TEXT.noData}</h2>
                <p>{TEXT.noDataHint}</p>
              </div>
            )}

            <section className="chart-grid" aria-label={TEXT.charts}>
              <ChartCard title={TEXT.hourlyTitle} ariaLabel={TEXT.hourlyTitle}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byHour} margin={{ top: 16, right: 12, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                    <XAxis dataKey="hour" tickFormatter={(hour) => `${String(hour).padStart(2, '0')}:00`} />
                    <YAxis allowDecimals={false} />
                    <Tooltip labelFormatter={(hour) => `${String(hour).padStart(2, '0')}:00`} />
                    <Bar dataKey="count" name={TEXT.incidents} radius={[4, 4, 0, 0]}>
                      {data.byHour.map((item) => (
                        <Cell
                          key={item.hour}
                          fill={item.hour >= 17 && item.hour <= 20 ? CHART_COLORS.accent : CHART_COLORS.primary}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <p className="chart-note">{TEXT.peakHours}</p>
              </ChartCard>

              <ChartCard title={TEXT.causesTitle} ariaLabel={TEXT.causesTitle}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={causeData} layout="vertical" margin={{ top: 8, right: 28, left: 18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={CHART_COLORS.grid} />
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis type="category" dataKey="label" width={112} />
                    <Tooltip />
                    <Bar dataKey="count" name={TEXT.incidents} fill={CHART_COLORS.primary} radius={[0, 4, 4, 0]}>
                      <LabelList dataKey="count" position="right" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title={TEXT.weekdayTitle} ariaLabel={TEXT.weekdayTitle}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byWeekday} margin={{ top: 16, right: 12, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                    <XAxis dataKey="day" tickFormatter={(day) => WEEKDAYS[day] || day} />
                    <YAxis allowDecimals={false} />
                    <Tooltip labelFormatter={(day) => WEEKDAYS[day] || day} />
                    <Bar dataKey="count" name={TEXT.incidents} radius={[4, 4, 0, 0]}>
                      {data.byWeekday.map((item) => (
                        <Cell
                          key={item.day}
                          fill={item.day === 'Fri' ? CHART_COLORS.accent : CHART_COLORS.primary}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <p className="chart-note">{TEXT.fridayNote}</p>
              </ChartCard>

              <ChartCard title={TEXT.monthlyTitle} ariaLabel={TEXT.monthlyTitle}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyData} margin={{ top: 16, right: 16, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                    <XAxis dataKey="month" />
                    <YAxis allowDecimals={false} />
                    <Line
                      type="monotone"
                      dataKey="count"
                      name={TEXT.incidents}
                      stroke={CHART_COLORS.primary}
                      strokeWidth={2}
                      dot={({ cx, cy, payload }) => (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={4}
                          fill={payload.isMonsoon ? CHART_COLORS.accent : CHART_COLORS.primary}
                          stroke="#fff"
                          strokeWidth={2}
                        />
                      )}
                      activeDot={{ r: 6 }}
                    />
                    <Tooltip content={({ active, payload, label }) => (
                      active && payload?.length ? (
                        <div className="chart-tooltip">
                          <strong>{label}</strong>
                          <span>{TEXT.incidents}: {payload[0].value}</span>
                          {['07', '08', '09'].includes(label?.slice(5, 7)) && <span>{TEXT.monsoon}</span>}
                        </div>
                      ) : null
                    )} />
                  </LineChart>
                </ResponsiveContainer>
                <p className="chart-note">{TEXT.monsoonNote}</p>
              </ChartCard>
            </section>
          </>
        )}
      </main>
    </>
  );
}

export default Dashboard;
