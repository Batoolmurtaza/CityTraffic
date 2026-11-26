import { HOTSPOT_TEXT } from '../../constants/dashboard';

function HighlightCards({ summary, onSelect }) {
  const cards = [
    ['highestRisk', HOTSPOT_TEXT.highestRisk, summary?.highestRisk],
    ['mostFatalities', HOTSPOT_TEXT.mostFatalities, summary?.mostFatalities],
    ['fastestRising', HOTSPOT_TEXT.fastestRising, summary?.fastestRising],
  ];
  return (
    <section className="hotspot-highlight-grid" aria-label="Hotspot highlights">
      {cards.map(([key, title, item]) => (
        <button type="button" className="hotspot-highlight-card" key={key} onClick={() => item && onSelect(item.id)}>
          <span>{title}</span>
          <strong>{item?.label || '—'}</strong>
          <b>{item?.value == null ? '—' : key === 'fastestRising' ? `${item.value}%` : item.value}</b>
        </button>
      ))}
    </section>
  );
}

export default HighlightCards;
