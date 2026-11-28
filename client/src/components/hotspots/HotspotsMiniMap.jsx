import { Circle, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { HOTSPOT_TEXT } from '../../constants/dashboard';

const COLOURS = { Critical: '#DC2626', High: '#EA580C', Medium: '#F59E0B', Low: '#94A3B8' };

function HotspotsMiniMap({ items, hoveredId, selected, onHover, onSelect }) {
  return (
    <section className="hotspot-map-card">
      <MapContainer center={[25.396, 68.3578]} zoom={12} scrollWheelZoom className="hotspot-map" bounds={[[25.08, 68.08], [25.72, 68.68]]}>
        <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {items.filter((item) => item.lat != null && item.lng != null).map((item) => (
          <Circle
            key={item.id}
            center={[item.lat, item.lng]}
            radius={180 + item.score * 5}
            pathOptions={{
              color: COLOURS[item.level_label] || '#5B6B78',
              fillColor: COLOURS[item.level_label] || '#5B6B78',
              fillOpacity: hoveredId === item.id || selected?.id === item.id ? 0.72 : 0.48,
              weight: hoveredId === item.id || selected?.id === item.id ? 4 : 2,
            }}
            eventHandlers={{ mouseover: () => onHover(item.id), mouseout: () => onHover(''), click: () => onSelect(item) }}
          >
            <Tooltip><strong>{item.label}</strong><br />{item.score} - {item.level_label}</Tooltip>
          </Circle>
        ))}
      </MapContainer>
      {selected?.lat != null && (
        <a className="live-map-link" href={`/map?lat=${selected.lat}&lng=${selected.lng}&zoom=16`}>{HOTSPOT_TEXT.openLiveMap}</a>
      )}
    </section>
  );
}

export default HotspotsMiniMap;
