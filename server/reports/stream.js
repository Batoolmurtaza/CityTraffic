const { Transform } = require('stream');
const { csvLine } = require('./csv');
const { renderPdf } = require('./pdf');
const reportService = require('./service');

function getFilename(data) {
  const extension = data.format;
  return `traffic-${data.type}-${data.from}_${data.to}.${extension}`;
}

function setDownloadHeaders(res, data) {
  const filename = getFilename(data);
  res.setHeader('Content-Type', data.format === 'pdf'
    ? 'application/pdf'
    : 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return filename;
}

function writeResponse(res, chunk) {
  if (res.write(chunk)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      res.removeListener('drain', onDrain);
      res.removeListener('error', onError);
      res.removeListener('close', onClose);
    };
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const onClose = () => {
      cleanup();
      reject(new Error('Client disconnected before CSV completed'));
    };
    res.once('drain', onDrain);
    res.once('error', onError);
    res.once('close', onClose);
  });
}

async function streamCsv(db, params, data, res) {
  let bytes = 0;
  let rowCount = 0;
  const write = async (value) => {
    bytes += Buffer.byteLength(value);
    await writeResponse(res, value);
  };
  await write('\uFEFF');
  await write(csvLine(data.csvColumns.map((column) => column.label)));

  if (params.type === 'incident_register') {
    const cursor = reportService.createRegisterCursor(db, params);
    try {
      while (await cursor.hasNext()) {
        const row = reportService.mapRegisterRow(await cursor.next());
        await write(csvLine(data.csvColumns.map((column) => row[column.key])));
        rowCount += 1;
      }
    } finally {
      await cursor.close();
    }
  } else {
    for (const row of data.csvRows) {
      await write(csvLine(data.csvColumns.map((column) => row[column.key])));
      rowCount += 1;
    }
  }
  res.end();
  await new Promise((resolve, reject) => {
    if (res.writableFinished) return resolve();
    res.once('finish', resolve);
    res.once('error', reject);
    res.once('close', () => {
      if (!res.writableFinished) reject(new Error('Client disconnected before CSV completed'));
    });
  });
  return { rowCount, sizeBytes: bytes };
}

async function streamPdf(data, res) {
  let sizeBytes = 0;
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      sizeBytes += chunk.length;
      callback(null, chunk);
    },
  });
  const doc = await renderPdf(data);
  doc.on('error', (error) => meter.destroy(error));
  meter.on('error', (error) => res.destroy(error));
  doc.pipe(meter).pipe(res);
  const completed = new Promise((resolve, reject) => {
    res.once('finish', resolve);
    res.once('error', reject);
    res.once('close', () => {
      if (!res.writableFinished) reject(new Error('Client disconnected before PDF completed'));
    });
  });
  doc.end();
  await completed;
  return { rowCount: data.rowCount, sizeBytes };
}

async function streamReport(db, params, data, res) {
  setDownloadHeaders(res, data);
  return data.format === 'pdf'
    ? streamPdf(data, res)
    : streamCsv(db, params, data, res);
}

module.exports = { streamReport, getFilename };
