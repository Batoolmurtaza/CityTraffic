import { useState } from 'react';
import FilterBar from '../FilterBar';
import { HOTSPOT_TEXT, TEXT } from '../../constants/dashboard';

const TIME_OPTIONS = [
  ['', 'All day'],
  ['7,10', 'Morning rush 07-10'],
  ['11,15', 'Midday 11-15'],
  ['17,21', 'Evening rush 17-21'],
  ['22,5', 'Night 22-05'],
];

function shiftDate(value, amount) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10);
}

function HotspotsFilterBar({ filters, areas, dateRange, initialFilters, onChange, onReset }) {
  const [weightsOpen, setWeightsOpen] = useState(false);
  const setPreset = (days) => onChange({ ...filters, from: shiftDate(filters.to || dateRange.max, -(days - 1)), to: filters.to || dateRange.max });
  const setTime = (value) => {
    if (!value) return onChange({ ...filters, hourFrom: undefined, hourTo: undefined });
    const [hourFrom, hourTo] = value.split(',').map(Number);
    onChange({ ...filters, hourFrom, hourTo });
  };

  return (
    <section className="hotspot-filter-panel" aria-label={TEXT.filters}>
      <div className="hotspot-presets" aria-label="Date presets">
        <button type="button" onClick={() => setPreset(30)}>Last 30</button>
        <button type="button" onClick={() => setPreset(90)}>Last 90</button>
        <button type="button" onClick={() => onChange({ ...filters, from: `${filters.to.slice(0, 4)}-01-01`, to: filters.to })}>This year</button>
      </div>
      <FilterBar
        filters={filters}
        areas={areas}
        onChange={onChange}
        onReset={onReset}
      />
      <div className="hotspot-extra-filters">
        <label className="filter-control">
          <span>{HOTSPOT_TEXT.level}</span>
          <select value={filters.level} onChange={(event) => onChange({ ...filters, level: event.target.value, page: 1 })}>
            <option value="segment">{HOTSPOT_TEXT.segment}</option>
            <option value="corridor">{HOTSPOT_TEXT.corridor}</option>
            <option value="junction">{HOTSPOT_TEXT.junction}</option>
            <option value="locality">{HOTSPOT_TEXT.locality}</option>
            <option value="zone">{HOTSPOT_TEXT.zone}</option>
          </select>
        </label>
        <label className="filter-control">
          <span>{HOTSPOT_TEXT.timeOfDay}</span>
          <select value={filters.hourFrom == null ? '' : `${filters.hourFrom},${filters.hourTo}`} onChange={(event) => setTime(event.target.value)}>
            {TIME_OPTIONS.map(([value, label]) => <option value={value} key={value || 'all'}>{label}</option>)}
          </select>
        </label>
        <div className="weights-wrap">
          <button type="button" className="reset-button" aria-expanded={weightsOpen} onClick={() => setWeightsOpen((open) => !open)}>
            {HOTSPOT_TEXT.scoringWeights}
          </button>
          {weightsOpen && (
            <div className="weights-popover">
              {[
                ['wF', HOTSPOT_TEXT.fatalWeight],
                ['wI', HOTSPOT_TEXT.injuryWeight],
                ['wP', HOTSPOT_TEXT.propertyWeight],
              ].map(([key, label]) => (
                <label className="weight-control" key={key}>
                  <span>{label}</span>
                  <input type="number" min="0" max="20" value={filters[key]} onChange={(event) => onChange({ ...filters, [key]: Number(event.target.value) })} />
                </label>
              ))}
              <p>{HOTSPOT_TEXT.formula}</p>
              <button type="button" onClick={() => onChange({ ...filters, wF: 5, wI: 3, wP: 1 })}>{HOTSPOT_TEXT.resetWeights}</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default HotspotsFilterBar;
