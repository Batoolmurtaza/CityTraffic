# CityTraffic

A traffic incident analytics platform. CityTraffic collects road incidents (crashes, breakdowns, blockages) in MongoDB and shows them as dashboards, maps, hotspot rankings, reports and data exports. It also has a review queue for moderating incoming incidents.

Built with **React + Vite** on the front end and **Node.js / Express + MongoDB** on the back end. Both deploy together on **Vercel**.

## Features

- **Dashboard**: KPIs and charts (Recharts) for incident volume, severity, causes and response times, filtered by date range, area and road.
- **Live map**: Leaflet map with clustered markers, a heatmap layer, hotspot overlays, a live feed of new incidents and a "nearby" geo search (`$geoNear`).
- **Hotspots**: road segments, localities and zones ranked by risk, with a detail drawer and CSV export.
- **Reports**: build, preview and generate reports as PDF (PDFKit) or CSV, with a history of past reports.
- **Exports**: download incident datasets with a row-count preview, rate limiting and download history.
- **Alerts**: subscribe to incidents by area or criteria and get in-app notifications.
- **Review queue**: move incidents through `pending → approved / rejected → dispatched → resolved` with validated transitions and a status history.
- **Admin**: manage areas, import road data from OpenStreetMap and browse the audit log.
- **Auth**: session-based login and registration (bcrypt, MongoDB-backed sessions, rate-limited sign-up).
- **Live simulator**: a script that streams realistic synthetic incidents into the database.

## Tech stack

| Layer    | Tools |
|----------|-------|
| Client   | React 19, React Router 7, Vite, Axios, Leaflet (`react-leaflet`, `leaflet.heat`, `leaflet.markercluster`), Recharts, Oxlint |
| Server   | Node.js, Express 5, MongoDB driver, Mongoose, Zod, PDFKit, bcryptjs |
| Database | MongoDB Atlas (2dsphere, compound, multikey and text indexes; aggregation pipelines) |
| Hosting  | Vercel (static client + serverless API function) |

## Project structure

```
CityTraffic/
├── api/index.js          # Vercel serverless entry; wraps the Express app
├── client/               # React front end (Vite)
│   └── src/
│       ├── pages/        # Dashboard, Map, Hotspots, Reports, Exports, Alerts, Queue, Admin, Auth
│       ├── components/   # Shared UI, map layers, report builder, hotspot widgets
│       ├── api/          # Axios wrappers per feature
│       └── context/      # Auth provider
├── server/               # Express API
│   ├── app.js            # App setup, MongoDB connection, route wiring
│   ├── server.js         # Local entry point (app.listen)
│   ├── routes/ controllers/ services/ models/ middleware/
│   ├── reports/ exports/ queue/   # Feature modules
│   ├── db/indexes.js     # Creates the indexes the API relies on
│   ├── db/queries.mongodb.js      # Query/update/aggregation examples (mongosh playground)
│   ├── scripts/liveSimulator.js   # Synthetic live incident generator
│   └── test/             # node:test unit tests
├── docs/report-figures/  # Figures used in the project report
└── vercel.json           # Build, function and rewrite config
```

## Getting started

### Prerequisites

- Node.js 20+
- A MongoDB database (MongoDB Atlas or local) containing the `traffic` data: `incidents`, `areas`, `roads`, `road_segments`

### 1. Install dependencies

```bash
npm install --prefix server
npm install --prefix client
```

### 2. Configure environment variables

Copy the examples and fill them in:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

**`server/.env`**

| Variable         | Description |
|------------------|-------------|
| `MONGODB_URI`    | MongoDB connection string |
| `SESSION_SECRET` | Long random string used for sessions |
| `NODE_ENV`       | `development` locally, `production` when deployed |
| `CLIENT_URL`     | Allowed client origin(s), comma-separated. Only needed if the client is on a different origin than the API. `http://localhost:5173` is allowed automatically in development. |
| `PORT`           | API port (defaults to `5000`) |

**`client/.env`**

| Variable       | Description |
|----------------|-------------|
| `VITE_API_URL` | Leave empty when client and API share one origin (Vercel). Set to the API origin if it is hosted separately, e.g. `http://localhost:5000` for local development. |

### 3. Create the database indexes

```bash
npm run db:indexes --prefix server            # create missing indexes
npm run db:indexes --prefix server -- --list  # list existing indexes
```

The script is safe to run more than once.

### 4. Run locally

```bash
# Terminal 1: API on http://localhost:5000
npm run dev --prefix server

# Terminal 2: client on http://localhost:5173
npm run dev --prefix client
```

Open http://localhost:5173, register an account and sign in.

### 5. (Optional) Stream live incidents

```bash
npm run simulate --prefix server
```

New incidents show up in the map's live feed and in the review queue.

## Scripts

| Location | Command           | Purpose |
|----------|-------------------|---------|
| server   | `npm run dev`     | Start the API with nodemon |
| server   | `npm start`       | Start the API |
| server   | `npm test`        | Run unit tests (`node --test`) |
| server   | `npm run simulate`| Run the live incident simulator |
| server   | `npm run db:indexes` | Create MongoDB indexes |
| client   | `npm run dev`     | Start the Vite dev server |
| client   | `npm run build`   | Build the client to `client/dist` |
| client   | `npm run lint`    | Lint with Oxlint |

## API overview

All endpoints are under `/api`. Everything except `/api/health` and `/api/auth/*` requires a signed-in session.

| Area       | Endpoints |
|------------|-----------|
| Health     | `GET /health` |
| Auth       | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Dashboard  | `GET /dashboard`, `/areas`, `/roads`, `/meta/date-range` |
| Map        | `GET /map/incidents`, `/map/heatmap`, `/map/live`, `/map/hotspots`, `/map/summary`, `/map/nearby`, `/incidents/:code` |
| Hotspots   | `GET /hotspots`, `/hotspots/summary`, `/hotspots/geo`, `/hotspots/export.csv`, `/hotspots/:level/:id/detail` |
| Reports    | `GET /reports/types`, `POST /reports/preview`, `POST /reports/generate`, `GET/DELETE /reports/history…` |
| Exports    | `GET /exports/datasets`, `/exports/count`, `/exports/download`, `GET/DELETE /exports/history…` |
| Alerts     | `GET/POST/PATCH/DELETE /alerts/subscriptions…`, `GET /alerts/notifications`, `POST /alerts/seen` |
| Queue      | `GET /queue`, `GET /queue/:id`, `POST /queue/:id/transition` |
| Admin      | `GET /admin/areas`, `POST /admin/areas/:id/osm-import`, `GET /admin/audit` |

## Database

The main collection is `incidents`. Each document holds a GeoJSON `location`, `severity` (`property | injury | fatal`), `status`, `occurredAt`, road/area/locality/zone references, `cause`, `vehicles`, `casualties`, `impact`, `weather`, `assignedDept` and a `statusHistory`.

- [server/db/indexes.js](server/db/indexes.js) defines every index, including 2dsphere, compound indexes ordered by the ESR (Equality, Sort, Range) rule, a multikey index on `vehicles.type`, and a text index.
- [server/db/queries.mongodb.js](server/db/queries.mongodb.js) is a mongosh / VS Code playground with query operators, update operators, aggregation pipelines and `explain()` checks:

  ```bash
  mongosh "$MONGODB_URI" server/db/queries.mongodb.js
  ```

## Deploying to Vercel

The repo deploys as one Vercel project ([vercel.json](vercel.json)):

- The client is built to `client/dist` and served as static files. Other routes fall back to `index.html`.
- Requests to `/api/*` go to the serverless function [api/index.js](api/index.js), which reuses the MongoDB connection while the instance stays warm.

Steps:

1. Import the repository into Vercel.
2. Set `MONGODB_URI`, `SESSION_SECRET` and `NODE_ENV=production` in the project's environment variables. `CLIENT_URL` and `VITE_API_URL` aren't needed because both parts share one origin.
3. Deploy.

## Testing

```bash
npm test --prefix server
```

The tests cover risk scoring, insights, the map service, the hotspots controller and reports.
