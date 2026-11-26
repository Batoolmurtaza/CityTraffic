import FilterBar from '../FilterBar';
import { REPORT_TEXT, TEXT } from '../../constants/dashboard';

function ReportBuilder({
  form,
  onChange,
  report,
  areas,
  maxDate,
  preset,
  onPreset,
  errors,
  onReset,
  disabled,
  generating,
}) {
  const update = (key, value) => onChange({ ...form, [key]: value });
  const updateFilters = (filters) => onChange({
    ...form,
    from: filters.from,
    to: filters.to,
    areaId: filters.areaId,
    severity: filters.severity,
  });
  const presets = [
    ['lastMonth', REPORT_TEXT.lastMonth],
    ['lastThreeMonths', REPORT_TEXT.lastThreeMonths],
    ['yearToDate', REPORT_TEXT.yearToDate],
    ['custom', REPORT_TEXT.customRange],
  ];

  return (
    <section className="report-card report-builder" aria-labelledby="report-builder-title">
      <h2 id="report-builder-title">{REPORT_TEXT.builderTitle}</h2>
      <label className="report-field">
        <span>{REPORT_TEXT.reportType}</span>
        <select
          value={form.type}
          onChange={(event) => onChange({ ...form, type: event.target.value })}
          aria-label={REPORT_TEXT.reportType}
        >
          {report.types.map((item) => (
            <option value={item.key} key={item.key}>{item.label}</option>
          ))}
        </select>
      </label>
      <p className="report-description">{report.type?.description}</p>
      {errors.form && <p className="report-field-error">{errors.form}</p>}

      <div className="report-date-presets" aria-label={REPORT_TEXT.presets}>
        {presets.map(([value, label]) => (
          <button
            type="button"
            className={preset === value ? 'selected' : ''}
            key={value}
            aria-pressed={preset === value}
            onClick={() => onPreset(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <FilterBar
        className="report-filter-panel"
        ariaLabel={REPORT_TEXT.builderTitle}
        filters={{
          from: form.from,
          to: form.to,
          severity: form.severity,
          type: '',
          areaId: form.areaId,
          weather: '',
          vehicle: '',
        }}
        areas={areas}
        maxDate={maxDate}
        visibleFields={['date', 'severity', 'area']}
        onChange={updateFilters}
        onReset={onReset}
      />
      {errors.date && <p className="report-field-error">{errors.date}</p>}

      <fieldset className="report-choice-group">
        <legend>{REPORT_TEXT.format}</legend>
        <div className="report-choice-row">
          {report.type?.formats.map((format) => (
            <label className="report-choice-chip" key={format}>
              <input
                type="radio"
                name="report-format"
                value={format}
                checked={form.format === format}
                onChange={() => update('format', format)}
              />
              <span>{format.toUpperCase()}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {report.type?.sections?.length > 0 && (
        <fieldset className="report-sections">
          <legend>{REPORT_TEXT.sections}</legend>
          {report.type.sections.map((section) => (
            <label className="report-checkbox" key={section.key}>
              <input
                type="checkbox"
                checked={form.sections.includes(section.key)}
                onChange={(event) => {
                  const sections = event.target.checked
                    ? [...form.sections, section.key]
                    : form.sections.filter((value) => value !== section.key);
                  update('sections', sections);
                }}
              />
              <span>{section.label}</span>
            </label>
          ))}
          {errors.sections && <p className="report-field-error">{errors.sections}</p>}
        </fieldset>
      )}

      {form.type === 'response_times' && (
        <label className="report-field">
          <span>{REPORT_TEXT.targetMinutes}</span>
          <input
            type="number"
            min="1"
            max="120"
            step="1"
            value={form.targetMinutes}
            onChange={(event) => update('targetMinutes', event.target.value)}
            aria-invalid={Boolean(errors.targetMinutes)}
          />
          {errors.targetMinutes && <span className="report-field-error">{errors.targetMinutes}</span>}
        </label>
      )}

      <label className="report-field">
        <span>{REPORT_TEXT.optionalTitle}</span>
        <input
          type="text"
          maxLength="120"
          value={form.title}
          onChange={(event) => update('title', event.target.value)}
        />
      </label>
      <label className="report-field">
        <span>{REPORT_TEXT.preparedFor}</span>
        <input
          type="text"
          maxLength="120"
          value={form.preparedFor}
          onChange={(event) => update('preparedFor', event.target.value)}
        />
      </label>
      <label className="report-field">
        <span>{REPORT_TEXT.notes}</span>
        <textarea
          rows="3"
          maxLength="500"
          value={form.notes}
          onChange={(event) => update('notes', event.target.value)}
        />
      </label>

      <div className="report-builder-actions">
        <button className="report-primary-button" type="submit" disabled={disabled}>
          {generating ? REPORT_TEXT.generating : REPORT_TEXT.generate}
        </button>
        <button className="report-secondary-button" type="button" onClick={onReset}>
          {REPORT_TEXT.reset}
        </button>
      </div>
      <span className="sr-only">{TEXT.filters}</span>
    </section>
  );
}

export default ReportBuilder;
