import {
  INCIDENT_TYPES,
  SEVERITIES,
  TEXT,
  VEHICLE_TYPES,
  WEATHER_TYPES,
} from '../constants/dashboard';

function FilterBar({
  filters,
  areas,
  onChange,
  onReset,
  visibleFields = ['date', 'severity', 'type', 'area', 'weather', 'vehicle', 'reset'],
  maxDate,
  ariaLabel = TEXT.filters,
  className = '',
}) {
  const visible = new Set(visibleFields);
  const update = (key, value) => onChange({ ...filters, [key]: value });

  return (
    <section className={`filter-panel ${className}`.trim()} aria-label={ariaLabel}>
      {visible.has('date') && <div className="date-filters">
        <label className="filter-control">
          <span>{TEXT.dateFrom}</span>
          <input
            type="date"
            value={filters.from.slice(0, 10)}
            max={filters.to || maxDate || undefined}
            onChange={(event) => update('from', event.target.value)}
          />
        </label>
        <label className="filter-control">
          <span>{TEXT.dateTo}</span>
          <input
            type="date"
            value={filters.to.slice(0, 10)}
            min={filters.from || undefined}
            max={maxDate || undefined}
            onChange={(event) => update('to', event.target.value)}
          />
        </label>
      </div>}

      {visible.has('severity') && <fieldset className="severity-filter">
        <legend>{TEXT.severity}</legend>
        <div className="severity-chips">
          {SEVERITIES.map((item) => (
            <label className={`severity-chip severity-${item.value}`} key={item.value}>
              <input
                type="checkbox"
                checked={filters.severity.includes(item.value)}
                onChange={(event) => {
                  const severity = event.target.checked
                    ? [...filters.severity, item.value]
                    : filters.severity.filter((value) => value !== item.value);
                  update('severity', severity);
                }}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </fieldset>}

      {visible.has('type') && <label className="filter-control">
        <span>{TEXT.type}</span>
        <select value={filters.type} onChange={(event) => update('type', event.target.value)}>
          <option value="">{TEXT.allTypes}</option>
          {INCIDENT_TYPES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
        </select>
      </label>}

      {visible.has('area') && <label className="filter-control">
        <span>{TEXT.area}</span>
        <select value={filters.areaId} onChange={(event) => update('areaId', event.target.value)}>
          <option value="">{TEXT.allAreas}</option>
          {areas.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}
        </select>
      </label>}

      {visible.has('weather') && <label className="filter-control">
        <span>{TEXT.weather}</span>
        <select value={filters.weather} onChange={(event) => update('weather', event.target.value)}>
          <option value="">{TEXT.allWeather}</option>
          {WEATHER_TYPES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
        </select>
      </label>}

      {visible.has('vehicle') && <label className="filter-control">
        <span>{TEXT.vehicle}</span>
        <select value={filters.vehicle} onChange={(event) => update('vehicle', event.target.value)}>
          <option value="">{TEXT.allVehicles}</option>
          {VEHICLE_TYPES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
        </select>
      </label>}

      {visible.has('reset') && <button className="reset-button" type="button" onClick={onReset}>{TEXT.reset}</button>}
    </section>
  );
}

export default FilterBar;
