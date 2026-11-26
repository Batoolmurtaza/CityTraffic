import { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const HYDERABAD_CENTER = [25.396, 68.3578]; // [lat, lng]

// Colors per severity (adjust keys to match your data)
const SEVERITY_COLORS = {
  low: "#2e9e4f",
  medium: "#f59e0b",
  high: "#dc2626",
  critical: "#7f1d1d",
};
const DEFAULT_COLOR = "#2563eb";

function getColor(incident) {
  const key = String(incident.severity || "").toLowerCase();
  return SEVERITY_COLORS[key] || DEFAULT_COLOR;
}

// Build a pin-shaped pointer in the given color
function createPin(color) {
  return L.divIcon({
    className: "", // remove Leaflet's default white box
    html: `
      <div style="
        width: 26px; height: 26px;
        background: ${color};
        border: 3px solid #fff;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      "></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26], // tip of the pin
    popupAnchor: [0, -26],
  });
}

// Zoom the map so every incident is visible
function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else {
      map.fitBounds(points, { padding: [40, 40] });
    }
  }, [points, map]);
  return null;
}

function Legend() {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 20,
        right: 10,
        zIndex: 1000,
        background: "#fff",
        padding: "8px 12px",
        borderRadius: 6,
        boxShadow: "0 1px 5px rgba(0,0,0,0.3)",
        fontSize: 13,
        color: "#222",
      }}
    >
      {Object.entries(SEVERITY_COLORS).map(([label, color]) => (
        <div key={label} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: color,
              display: "inline-block",
            }}
          />
          {label.charAt(0).toUpperCase() + label.slice(1)}
        </div>
      ))}
    </div>
  );
}

function IncidentMap({ incidents = [], height = "500px" }) {
  // Keep only incidents with valid GeoJSON points
  const mappable = incidents.filter(
    (i) =>
      i.location?.type === "Point" &&
      Array.isArray(i.location.coordinates) &&
      i.location.coordinates.length === 2
  );

  // GeoJSON is [lng, lat], Leaflet wants [lat, lng]
  const points = mappable.map((i) => [
    i.location.coordinates[1],
    i.location.coordinates[0],
  ]);

  return (
    <div style={{ position: "relative" }}>
      <MapContainer
        center={HYDERABAD_CENTER}
        zoom={13}
        style={{ height, width: "100%", borderRadius: 8 }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <FitBounds points={points} />

        {mappable.map((incident, index) => (
          <Marker
            key={incident._id}
            position={points[index]}
            icon={createPin(getColor(incident))}
          >
            <Popup>
              <strong>{incident.title || incident.type || "Incident"}</strong>
              {incident.severity && <div>Severity: {incident.severity}</div>}
              {incident.road && <div>Road: {incident.road}</div>}
              {incident.description && <div>{incident.description}</div>}
              {incident.createdAt && (
                <div style={{ color: "#666", marginTop: 4 }}>
                  {new Date(incident.createdAt).toLocaleString()}
                </div>
              )}
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      <Legend />
    </div>
  );
}

export default IncidentMap;