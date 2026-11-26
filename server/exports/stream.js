const { csvLine } = require('../reports/csv');
const { DATASETS } = require('./datasets');
const { createRowCursor, mapRow } = require('./service');

function getFilename(params) {
  return `traffic-${params.dataset}-${params.from.toISOString().slice(0, 10)}_${params.to.toISOString().slice(0, 10)}.${params.format}`;
}

function setHeaders(res, params) {
  const filename = getFilename(params);
  res.setHeader('Content-Type', params.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return filename;
}

function writeChunk(res, chunk) {
  if (res.write(chunk)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      res.removeListener('drain', onDrain);
      res.removeListener('error', onError);
      res.removeListener('close', onClose);
    };
    const onDrain = () => { cleanup(); resolve(); };
    const onError = (error) => { cleanup(); reject(error); };
    const onClose = () => { cleanup(); reject(new Error('Client disconnected before export completed')); };
    res.once('drain', onDrain);
    res.once('error', onError);
    res.once('close', onClose);
  });
}

async function streamExport(Incident, params, res) {
  setHeaders(res, params);
  const cursor = await createRowCursor(Incident, params);
  const textColumns = DATASETS[params.dataset].columns.map((column) => column.type === 'text');
  let bytes = 0;
  let rowCount = 0;
  const write = async (value) => {
    bytes += Buffer.byteLength(value);
    await writeChunk(res, value);
  };

  const finished = new Promise((resolve, reject) => {
    res.once('finish', resolve);
    res.once('error', reject);
    res.once('close', () => {
      if (!res.writableFinished) reject(new Error('Client disconnected before export completed'));
    });
  });

  try {
    if (params.format === 'csv') {
      await write('\uFEFF');
      await write(csvLine(DATASETS[params.dataset].columns.map((column) => column.label), textColumns));
    } else {
      await write('[');
    }

    while (true) {
      const sourceRow = await cursor.next();
      if (!sourceRow) break;
      const row = mapRow(params.dataset, sourceRow);
      if (params.format === 'csv') {
        await write(csvLine(DATASETS[params.dataset].columns.map((column) => row[column.key]), textColumns));
      } else {
        await write(`${rowCount ? ',' : ''}${JSON.stringify(row)}`);
      }
      rowCount += 1;
    }

    if (params.format === 'json') await write(']');
    res.end();
    await finished;
    return { rowCount, sizeBytes: bytes, filename: getFilename(params) };
  } catch (error) {
    res.destroy(error);
    throw error;
  } finally {
    await cursor.close();
  }
}

module.exports = { streamExport, getFilename };
