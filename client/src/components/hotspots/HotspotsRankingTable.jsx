import { HOTSPOT_TEXT } from '../../constants/dashboard';

function Trend({ item }) {
  if (item.trendPct == null) return <span className="trend-new">New</span>;
  const risen = item.trendPct >= 0;
  return <span className={risen ? 'trend-worse' : 'trend-better'}>{risen ? '↑' : '↓'} {Math.abs(item.trendPct)}%</span>;
}

function HotspotsRankingTable({ data, loading, error, selectedId, hoveredId, onHover, onSelect, onSort, sort, order, onPage, onSearch, q, onCsv }) {
  const setSort = (column) => onSort(column === sort && order === 'desc' ? 'asc' : 'desc', column);
  const ariaSort = (column) => sort === column ? (order === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <section className="hotspot-table-card">
      <div className="hotspot-table-toolbar">
        <label><span className="sr-only">{HOTSPOT_TEXT.search}</span><input type="search" value={q} onChange={(event) => onSearch(event.target.value)} placeholder={HOTSPOT_TEXT.search} /></label>
        <button type="button" onClick={onCsv}>{HOTSPOT_TEXT.downloadCsv}</button>
      </div>
      {error ? <div className="error-state"><span>{HOTSPOT_TEXT.tableError}</span></div> : (
        <div className="hotspot-table-scroll">
          <table>
            <thead>
              <tr>
                <th>{HOTSPOT_TEXT.rank}</th>
                <th>{HOTSPOT_TEXT.roadOrJunction}</th>
                <th>{HOTSPOT_TEXT.area}</th>
                <th aria-sort={ariaSort('incidents')}><button type="button" onClick={() => setSort('incidents')}>{HOTSPOT_TEXT.roadOrJunction === 'Road / junction' ? 'Incidents' : 'Incidents'}</button></th>
                <th aria-sort={ariaSort('fatal')}><button type="button" onClick={() => setSort('fatal')}>Fatal</button></th>
                <th>Injury</th>
                <th aria-sort={ariaSort('score')}><button type="button" onClick={() => setSort('score')}>{HOTSPOT_TEXT.riskScore}</button></th>
                <th aria-sort={ariaSort('trend')}><button type="button" onClick={() => setSort('trend')}>{HOTSPOT_TEXT.trend}</button></th>
              </tr>
            </thead>
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index}>{Array.from({ length: 8 }, (_, cell) => <td key={cell}><span className="table-skeleton" /></td>)}</tr>) :
                data.items.map((item, index) => (
                  <tr
                    key={item.id}
                    className={`${selectedId === item.id ? 'selected' : ''} ${hoveredId === item.id ? 'hovered' : ''}`}
                    tabIndex="0"
                    onMouseEnter={() => onHover(item.id)}
                    onMouseLeave={() => onHover('')}
                    onFocus={() => onHover(item.id)}
                    onBlur={() => onHover('')}
                    onClick={() => onSelect(item)}
                    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(item); } }}
                  >
                    <td>{(data.page - 1) * data.pageSize + index + 1}</td>
                    <td><strong>{item.label}</strong></td>
                    <td>{item.area || '—'}</td>
                    <td>{item.incidents}</td>
                    <td>{item.fatal}</td>
                    <td>{item.injury}</td>
                    <td>
                      <div className="risk-score" style={{ '--risk-colour': item.levelColour }}>
                        <span className="risk-bar"><span style={{ width: `${item.score}%` }} /></span>
                        <strong>{item.score}</strong>
                        <small>{item.level_label}</small>
                      </div>
                    </td>
                    <td><Trend item={item} /></td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!loading && !data.items.length && <div className="empty-state"><h2>{HOTSPOT_TEXT.noHotspots}</h2></div>}
        </div>
      )}
      <div className="hotspot-pagination">
        <span>Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</span>
        <button type="button" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</button>
        <button type="button" disabled={data.page >= Math.ceil(data.total / data.pageSize)} onClick={() => onPage(data.page + 1)}>Next</button>
      </div>
    </section>
  );
}

export default HotspotsRankingTable;
