import { TEXT } from '../constants/dashboard';

function KpiCard({
  title,
  value,
  suffix,
  currentValue,
  previousValue,
  lowerIsBetter = false,
  hideChange = false,
  className = 'kpi-card',
}) {
  const hasPrevious = previousValue > 0;
  const change = hasPrevious ? ((currentValue - previousValue) / previousValue) * 100 : null;
  const isWorse = lowerIsBetter ? change > 0 : change < 0;
  const direction = change > 0 ? TEXT.changeUp : TEXT.changeDown;
  const changeText = hasPrevious
    ? `${direction} ${Math.abs(change).toFixed(1)}% ${TEXT.vsPrevious}`
    : TEXT.noPrevious;

  return (
    <article className={className}>
      <h2>{title}</h2>
      <p className="kpi-value">
        {value}
        {suffix && <span className="kpi-suffix"> {suffix}</span>}
      </p>
      {!hideChange && (
        <p className={`kpi-change ${hasPrevious && change !== 0 ? (isWorse ? 'worse' : 'better') : 'neutral'}`}>
          {hasPrevious && <span aria-hidden="true">{change > 0 ? '↑' : change < 0 ? '↓' : '•'} </span>}
          {change === 0 ? `0.0% ${TEXT.vsPrevious}` : changeText}
        </p>
      )}
    </article>
  );
}

export default KpiCard;
