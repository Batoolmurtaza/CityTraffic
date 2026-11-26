import { memo, useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet.heat';
import 'leaflet.markercluster';
import { GeoJSON, Marker, Popup, ScaleControl, useMap, useMapEvents } from 'react-leaflet';
import { INCIDENT_TYPES, TEXT } from '../../constants/dashboard';

const SEVERITY_COLORS = {
  fatal: '#B42318',
  injury: '#C2410C',
  property: '#8A6500',
};

const TYPE_GLYPHS = {
  crash: TEXT.mapCrashGlyph,
  breakdown: TEXT.mapBreakdownGlyph,
  closure: TEXT.mapClosureGlyph,
  waterlogging: TEXT.mapWaterloggingGlyph,
  stray_animal: TEXT.mapAnimalGlyph,
};

const SEVERITY_GLYPHS = {
  fatal: TEXT.mapFatalGlyph,
  injury: TEXT.mapInjuryGlyph,
  property: TEXT.mapPropertyGlyph,
};

const TYPE_LABELS = Object.fromEntries(INCIDENT_TYPES.map(({ value, label }) => [value, label]));
function markerIcon(incident, isNew) {
  const severity = incident.severity || 'property';
  return L.divIcon({
    className: 'incident-marker-shell',
    html: `<span class="incident-marker severity-shape-${severity}${isNew ? ' incident-marker-pulse' : ''}" style="--marker-color:${SEVERITY_COLORS[severity] || SEVERITY_COLORS.property}"><span class="marker-severity-glyph">${SEVERITY_GLYPHS[severity] || SEVERITY_GLYPHS.property}</span><span class="marker-type-glyph">${TYPE_GLYPHS[incident.type] || '•'}</span></span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

const IncidentMarker = memo(function IncidentMarker({ feature, isNew, onSelect }) {
  const incident = feature.properties;
  const [lng, lat] = feature.geometry.coordinates;
  const icon = useMemo(() => markerIcon(incident, isNew), [incident, isNew]);
  return (
    <Marker
      position={[lat, lng]}
      icon={icon}
      eventHandlers={{ click: () => onSelect(incident.code) }}
    >
      <Popup>
        <div className="map-popup">
          <strong>{incident.code}</strong>
          <span>{TYPE_LABELS[incident.type] || incident.type}</span>
          <span>{incident.locationName || TEXT.mapLocation}</span>
          <button type="button" onClick={() => onSelect(incident.code)}>{TEXT.mapDetail}</button>
        </div>
      </Popup>
    </Marker>
  );
});

export function IncidentMarkers({ features, newCodes, onSelect }) {
  return features.map((feature) => (
    <IncidentMarker
      key={feature.properties.code}
      feature={feature}
      isNew={newCodes.has(feature.properties.code)}
      onSelect={onSelect}
    />
  ));
}

export function ClusterLayer({ features, onSelect }) {
  const map = useMap();
  const clusterRef = useRef(null);
  const markersRef = useRef(new Map());

  useEffect(() => {
    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 55,
      iconCreateFunction(group) {
        const children = group.getAllChildMarkers();
        const counts = { fatal: 0, injury: 0, property: 0 };
        children.forEach((marker) => { counts[marker.options.severity] += 1; });
        const highest = counts.fatal ? 'fatal' : counts.injury ? 'injury' : 'property';
        return L.divIcon({
          className: `severity-cluster severity-cluster-${highest}`,
          html: `<span>${group.getChildCount()}</span>`,
          iconSize: [38, 38],
        });
      },
    });
    cluster.addTo(map);
    clusterRef.current = cluster;
    const markers = markersRef.current;
    return () => {
      map.removeLayer(cluster);
      clusterRef.current = null;
      markers.clear();
    };
  }, [map]);

  useEffect(() => {
    const cluster = clusterRef.current;
    if (!cluster) return;
    const liveCodes = new Set(features.map((feature) => feature.properties.code));
    for (const [code, marker] of markersRef.current) {
      if (!liveCodes.has(code)) {
        cluster.removeLayer(marker);
        markersRef.current.delete(code);
      }
    }
    for (const feature of features) {
      const incident = feature.properties;
      const [lng, lat] = feature.geometry.coordinates;
      const existing = markersRef.current.get(incident.code);
      if (existing) {
        if (existing.getLatLng().lat !== lat || existing.getLatLng().lng !== lng) {
          existing.setLatLng([lat, lng]);
        }
        continue;
      }
      const marker = L.marker([lat, lng], {
        icon: markerIcon(incident, false),
        severity: incident.severity,
        title: incident.code,
      });
      marker.on('click', () => onSelect(incident.code));
      const popup = document.createElement('div');
      const code = document.createElement('strong');
      code.textContent = incident.code;
      const type = document.createElement('div');
      type.textContent = TYPE_LABELS[incident.type] || '';
      const location = document.createElement('div');
      location.textContent = incident.locationName || '';
      popup.append(code, type, location);
      marker.bindPopup(popup);
      cluster.addLayer(marker);
      markersRef.current.set(incident.code, marker);
    }
  }, [features, onSelect]);

  return null;
}

export function HeatLayer({ points }) {
  const map = useMap();
  const layerRef = useRef(null);
  useEffect(() => {
    const layer = L.heatLayer([], {
      radius: 25,
      blur: 20,
      maxZoom: 17,
      gradient: { 0.25: '#72c7bd', 0.55: '#F59E0B', 1: '#B42318' },
    }).addTo(map);
    layerRef.current = layer;
    return () => {
      map.removeLayer(layer);
      layerRef.current = null;
    };
  }, [map]);
  useEffect(() => {
    layerRef.current?.setLatLngs(points);
  }, [points]);
  return null;
}

export function TalukaBoundaries({ areas }) {
  const data = useMemo(() => ({
    type: 'FeatureCollection',
    features: areas.filter((area) => area.boundary).map((area) => ({
      type: 'Feature',
      properties: { name: area.name },
      geometry: area.boundary,
    })),
  }), [areas]);
  return (
    <GeoJSON
      data={data}
      style={() => ({ color: '#0F766E', weight: 2, fillColor: '#0F766E', fillOpacity: 0.05 })}
      onEachFeature={(feature, layer) => layer.bindTooltip(feature.properties.name)}
    />
  );
}

export function MapEvents({ onBounds, onContextMenu }) {
  const map = useMapEvents({
    moveend() {
      const bounds = map.getBounds();
      onBounds(`${bounds.getWest()},${bounds.getSouth()},${bounds.getEast()},${bounds.getNorth()}`);
    },
    click() {
      onContextMenu(null);
    },
    contextmenu(event) {
      onContextMenu({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });

  useEffect(() => {
    const container = map.getContainer();
    let pressTimer;
    const touchStart = (event) => {
      const touch = event.touches[0];
      if (!touch) return;
      pressTimer = window.setTimeout(() => {
        const rect = container.getBoundingClientRect();
        const point = map.containerPointToLatLng([
          touch.clientX - rect.left,
          touch.clientY - rect.top,
        ]);
        onContextMenu({ lat: point.lat, lng: point.lng });
      }, 650);
    };
    const touchEnd = () => window.clearTimeout(pressTimer);
    container.addEventListener('touchstart', touchStart, { passive: true });
    container.addEventListener('touchend', touchEnd);
    container.addEventListener('touchmove', touchEnd);
    return () => {
      window.clearTimeout(pressTimer);
      container.removeEventListener('touchstart', touchStart);
      container.removeEventListener('touchend', touchEnd);
      container.removeEventListener('touchmove', touchEnd);
    };
  }, [map, onContextMenu]);

  useEffect(() => {
    const bounds = map.getBounds();
    onBounds(`${bounds.getWest()},${bounds.getSouth()},${bounds.getEast()},${bounds.getNorth()}`);
  }, [map, onBounds]);
  return null;
}

export function MapActions({ actionRef }) {
  const map = useMap();
  useEffect(() => {
    actionRef.current = {
      flyTo: (lat, lng, zoom = 16) => map.flyTo([lat, lng], zoom, { duration: 0.8 }),
      zoomIn: () => map.zoomIn(),
      zoomOut: () => map.zoomOut(),
      getContainer: () => map.getContainer(),
      setView: (lat, lng, zoom) => map.setView([lat, lng], zoom),
    };
  }, [actionRef, map]);
  return <ScaleControl position="bottomleft" />;
}
