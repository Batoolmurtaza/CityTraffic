const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Same workaround as server/app.js: some local networks fail Atlas SRV lookups.
require('dns').setServers(['8.8.8.8', '8.8.4.4']);

const { MongoClient, ObjectId } = require('mongodb');

const URI = process.env.MONGODB_URI;
if (!URI) throw new Error('MONGODB_URI must be set in the server environment');

const client = new MongoClient(URI);
const simulatorActor = new ObjectId();
const simulatedIds = new Set();
let timer;
let stopping = false;

const randomItem = (items) => items[Math.floor(Math.random() * items.length)];
const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function roadWeight(road) {
  const type = String(road.type || '').toLowerCase();
  return /motorway|trunk|primary|highway|main/.test(`${type} ${road.name || ''}`) ? 5
    : /secondary|arterial|boulevard/.test(`${type} ${road.name || ''}`) ? 3 : 1;
}

function randomRoad(roads) {
  const totalWeight = roads.reduce((sum, road) => sum + roadWeight(road), 0);
  let choice = Math.random() * totalWeight;
  for (const road of roads) {
    choice -= roadWeight(road);
    if (choice <= 0) return road;
  }
  return roads[roads.length - 1];
}

function pointOnRoad(geometry) {
  if (geometry.type === 'Point') {
    const [lng, lat] = geometry.coordinates;
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * 10;
    return [
      lng + Math.cos(angle) * distance / (111320 * Math.max(Math.cos(lat * Math.PI / 180), 0.1)),
      lat + Math.sin(angle) * distance / 110540,
    ];
  }

  const segmentIndex = Math.floor(Math.random() * (geometry.coordinates.length - 1));
  const start = geometry.coordinates[segmentIndex];
  const end = geometry.coordinates[segmentIndex + 1];
  const progress = Math.random();
  const lng = start[0] + (end[0] - start[0]) * progress;
  const lat = start[1] + (end[1] - start[1]) * progress;
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.random() * 10;
  return [
    lng + Math.cos(angle) * distance / (111320 * Math.max(Math.cos(lat * Math.PI / 180), 0.1)),
    lat + Math.sin(angle) * distance / 110540,
  ];
}

async function nextCode(incidents) {
  const [result] = await incidents.aggregate([
    { $match: { code: { $regex: /^INC-\d+$/ } } },
    {
      $set: {
        serial: {
          $convert: {
            input: { $arrayElemAt: [{ $split: ['$code', '-'] }, 1] },
            to: 'long',
            onError: 0,
            onNull: 0,
          },
        },
      },
    },
    { $group: { _id: null, max: { $max: '$serial' } } },
  ]).toArray();
  let serial = Number(result?.max || 0) + 1;
  let code = `INC-${serial}`;
  while (await incidents.findOne({ code }, { projection: { _id: 1 } })) {
    serial += 1;
    code = `INC-${serial}`;
  }
  return code;
}

function createIncident(road, code, now, coordinates) {
  const evening = new Date(now).getUTCHours() >= 12 && new Date(now).getUTCHours() <= 16;
  const type = Math.random() < 0.76 ? 'crash'
    : randomItem(['breakdown', 'closure', 'waterlogging', 'stray_animal']);
  const severity = randomItem(['property', 'property', 'injury', 'injury', 'fatal']);
  const vehicleType = Math.random() < 0.72 ? 'motorcycle'
    : randomItem(['rickshaw', 'car', 'bus', 'truck', 'donkey_cart']);
  const pendingAt = new Date(now.getTime() - 1);

  const incident = {
    code,
    type,
    severity,
    status: 'approved',
    location: { type: 'Point', coordinates },
    locationName: road.label || road.name,
    occurredAt: now,
    roadId: road._id,
    cause: type === 'waterlogging' ? 'waterlogging'
      : type === 'stray_animal' ? 'stray_animals'
        : randomItem(['overspeeding', 'no_helmet', 'wrong_side', 'signal_violation', 'mechanical']),
    vehicles: [{ type: vehicleType, count: randomInt(1, 2) }],
    casualties: {
      killed: severity === 'fatal' ? randomInt(1, 2) : 0,
      injured: severity === 'fatal' ? randomInt(0, 2) : severity === 'injury' ? randomInt(1, 3) : 0,
    },
    impact: {
      delayMin: randomInt(5, evening ? 35 : 22),
      lanesBlocked: type === 'closure' ? randomInt(1, 2) : randomInt(0, 1),
      congestionKm: Number((Math.random() * 2.5).toFixed(1)),
      durationMin: randomInt(10, 90),
    },
    weather: {
      condition: randomItem(['clear', 'haze', 'rain', 'fog']),
      tempC: randomInt(22, 38),
    },
    // Must match the incidents collection validator's enum.
    assignedDept: randomItem(['police', 'rescue', 'fire']),
    statusHistory: [
      { status: 'pending', at: pendingAt, by: simulatorActor },
      { status: 'approved', at: now, by: simulatorActor },
    ],
    createdAt: now,
    updatedAt: now,
  };
  if (road.areaId) incident.areaId = road.areaId;
  if (road.localityId) incident.localityId = road.localityId;
  return incident;
}

async function progressOwnIncidents(incidents, now) {
  for (const id of simulatedIds) {
    const incident = await incidents.findOne(
      { _id: id, status: { $in: ['approved', 'dispatched'] } },
      { projection: { status: 1, createdAt: 1 } },
    );
    if (!incident) {
      simulatedIds.delete(id);
      continue;
    }
    const ageMin = (now - incident.createdAt) / 60000;
    const status = incident.status === 'approved' && ageMin >= 3 ? 'dispatched'
      : incident.status === 'dispatched' && ageMin >= 8 ? 'resolved' : null;
    if (status) {
      await incidents.updateOne(
        { _id: id },
        {
          $set: { status, updatedAt: now },
          $push: { statusHistory: { status, at: now, by: simulatorActor } },
        },
      );
      if (status === 'resolved') simulatedIds.delete(id);
      console.log(`[simulator] ${incident._id}: ${status}`);
    }
  }
}

async function simulate(db) {
  const incidents = db.collection('incidents');
  const roads = await db.collection('roads').find({
    'geometry.type': { $in: ['Point', 'LineString'] },
  }).toArray();
  const candidates = roads.filter((road) => road.geometry?.type === 'Point'
    ? road.geometry.coordinates?.length === 2
    : road.geometry?.coordinates?.length >= 2);
  if (!candidates.length) throw new Error('No roads with usable Point or LineString geometry were found');

  const now = new Date();
  await progressOwnIncidents(incidents, now);
  const road = randomRoad(candidates);
  const code = await nextCode(incidents);
  const incident = createIncident(road, code, now, pointOnRoad(road.geometry));
  const result = await incidents.insertOne(incident);
  simulatedIds.add(result.insertedId);
  console.log(`[simulator] Inserted ${code} on ${incident.locationName}`);
}

async function stop() {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  await client.close();
  console.log('[simulator] Stopped');
  process.exit(0);
}

async function start() {
  await client.connect();
  const db = client.db('traffic');
  console.log('[simulator] Connected; creating one incident every 15-30 seconds');
  const run = async () => {
    if (stopping) return;
    try {
      await simulate(db);
    } catch (error) {
      console.error('[simulator] Could not create incident:', error.message);
    }
    if (!stopping) timer = setTimeout(run, randomInt(15000, 30000));
  };
  await run();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

start().catch(async (error) => {
  console.error('[simulator] Could not start:', error);
  await client.close();
  process.exitCode = 1;
});
