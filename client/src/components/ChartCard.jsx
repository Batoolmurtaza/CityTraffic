function ChartCard({ title, ariaLabel, children }) {
  return (
    <article className="chart-card">
      <h2>{title}</h2>
      <figure className="chart-container" aria-label={ariaLabel}>
        {children}
      </figure>
    </article>
  );
}

export default ChartCard;
