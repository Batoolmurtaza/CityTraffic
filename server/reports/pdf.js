// pdfkit's CommonJS build require()s fontkit, which is ESM-only. Vercel's
// runtime rejects that, so load pdfkit's ESM build lazily via import().
let pdfkitPromise;
function loadPdfKit() {
  if (!pdfkitPromise) pdfkitPromise = import('pdfkit').then((mod) => mod.default);
  return pdfkitPromise;
}
const fs = require('fs');

const TIMEZONE = 'Asia/Karachi';
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const FOOTER_SPACE = 54;

function formatGeneratedAt(date) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: TIMEZONE,
  }).format(date);
}

function display(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1);
  return String(value);
}

function addHeader(doc, data, generatedAt, fontName) {
  const width = PAGE_WIDTH - MARGIN * 2;
  let y = 34;
  doc.fillColor('#12202b').font(fontName).fontSize(18).text(data.title, MARGIN, y, { width });
  y += doc.heightOfString(data.title, { width }) + 6;
  const range = `${data.from} to ${data.to}  |  Generated ${formatGeneratedAt(generatedAt)} Asia/Karachi`;
  doc.fillColor('#53616a').fontSize(9).text(range, MARGIN, y, { width });
  y += doc.heightOfString(range, { width }) + 3;
  const filters = [];
  if (data.areaName) filters.push(`Taluka: ${data.areaName}`);
  if (data.severity?.length) filters.push(`Severity: ${data.severity.join(', ')}`);
  if (data.preparedFor) filters.push(`Prepared for: ${data.preparedFor}`);
  if (filters.length) {
    const text = filters.join('  |  ');
    doc.text(text, MARGIN, y, { width });
    y += doc.heightOfString(text, { width }) + 3;
  }
  if (data.notes) {
    const text = `Notes: ${data.notes}`;
    doc.text(text, MARGIN, y, { width });
    y += doc.heightOfString(text, { width }) + 3;
  }
  doc.moveTo(MARGIN, y + 3).lineTo(PAGE_WIDTH - MARGIN, y + 3).strokeColor('#dde3e8').stroke();
  doc.y = y + 17;
}

function addSectionTitle(doc, title, data, generatedAt, fontName) {
  if (doc.y > PAGE_HEIGHT - FOOTER_SPACE - 70) {
    doc.addPage();
    addHeader(doc, data, generatedAt, fontName);
  }
  doc.moveDown(0.7);
  doc.fillColor('#0f766e').font(fontName).fontSize(13).text(title, MARGIN, doc.y, {
    width: PAGE_WIDTH - MARGIN * 2,
  });
  doc.moveDown(0.5);
  doc.fillColor('#12202b').font(fontName);
}

function addTable(doc, table, data, generatedAt, fontName) {
  const columns = table.columns || [];
  if (!columns.length) return;
  const width = PAGE_WIDTH - MARGIN * 2;
  const columnWidth = width / columns.length;
  const rowHeight = 24;
  const drawHeader = () => {
    const y = doc.y;
    doc.rect(MARGIN, y, width, rowHeight).fill('#eaf1f2');
    doc.fillColor('#12202b').font(fontName).fontSize(8);
    columns.forEach((column, index) => {
      doc.text(column.label || column.key, MARGIN + index * columnWidth + 4, y + 7, {
        width: columnWidth - 8,
        height: 12,
        ellipsis: true,
      });
    });
    doc.y = y + rowHeight;
    doc.font(fontName);
  };

  drawHeader();
  doc.fontSize(8);
  for (const row of table.rows || []) {
    if (doc.y + rowHeight > PAGE_HEIGHT - FOOTER_SPACE) {
      doc.addPage();
      addHeader(doc, data, generatedAt, fontName);
      drawHeader();
    }
    const y = doc.y;
    columns.forEach((column, index) => {
      doc.fillColor('#12202b').text(display(row[column.key]), MARGIN + index * columnWidth + 4, y + 7, {
        width: columnWidth - 8,
        height: 12,
        ellipsis: true,
      });
    });
    doc.moveTo(MARGIN, y + rowHeight).lineTo(PAGE_WIDTH - MARGIN, y + rowHeight)
      .strokeColor('#edf0f2').stroke();
    doc.y = y + rowHeight;
  }
  doc.moveDown(0.4);
}

function addBars(doc, chart, data, generatedAt, fontName) {
  if (doc.y + 132 > PAGE_HEIGHT - FOOTER_SPACE) {
    doc.addPage();
    addHeader(doc, data, generatedAt, fontName);
  }
  const chartData = (chart.data || []).slice(0, 24);
  const max = Math.max(1, ...chartData.map((item) => Number(item.value) || 0));
  const chartWidth = PAGE_WIDTH - MARGIN * 2;
  const barWidth = chartWidth / Math.max(chartData.length, 1) - 5;
  const baseline = doc.y + 92;
  chartData.forEach((item, index) => {
    const height = Math.max(1, (Number(item.value) / max) * 62);
    const x = MARGIN + index * (barWidth + 5);
    doc.rect(x, baseline - height, barWidth, height).fill('#0f766e');
    if (chartData.length <= 12 || index % 4 === 0) {
      const label = chartData.length <= 12 ? String(item.label) : String(item.label).slice(0, 2);
      doc.fillColor('#53616a').fontSize(7).text(label, x, baseline + 5, {
        width: barWidth,
        height: 18,
        ellipsis: true,
        align: 'center',
      });
    }
  });
  doc.y = baseline + 26;
}

function addSection(doc, section, data, generatedAt, fontName) {
  addSectionTitle(doc, section.title, data, generatedAt, fontName);
  if (section.text) {
    doc.fillColor('#34434c').fontSize(9).text(section.text, MARGIN, doc.y, {
      width: PAGE_WIDTH - MARGIN * 2,
      lineGap: 3,
    });
    doc.moveDown(0.5);
  }
  if (section.kpis?.length) {
    const columns = section.kpis.map((item) => ({ key: item.key, label: item.label }));
    addTable(doc, { columns, rows: [Object.fromEntries(section.kpis.map((item) => [item.key, display(item.value)]))] }, data, generatedAt, fontName);
  }
  if (section.chart) addBars(doc, section.chart, data, generatedAt, fontName);
  for (const table of section.tables || []) addTable(doc, table, data, generatedAt, fontName);
}

async function renderPdf(data, options = {}) {
  const PDFDocument = await loadPdfKit();
  const fontPath = options.fontPath || process.env.REPORT_FONT_PATH;
  if (fontPath && !fs.existsSync(fontPath)) {
    throw new Error(`REPORT_FONT_PATH does not exist: ${fontPath}`);
  }
  const generatedAt = new Date();
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: data.title, Author: 'Hyderabad Traffic Insights' },
  });
  if (fontPath) {
    doc.registerFont('ReportFont', fontPath);
  }
  const fontName = fontPath ? 'ReportFont' : 'Helvetica';
  addHeader(doc, data, generatedAt, fontName);
  for (const section of data.sections) addSection(doc, section, data, generatedAt, fontName);
  const disclaimer = options.disclaimer || process.env.REPORT_DISCLAIMER
    || 'Generated from Hyderabad Traffic Insights data';
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    doc.fontSize(8).fillColor('#63717b')
      .text(disclaimer, MARGIN, PAGE_HEIGHT - 35, { width: PAGE_WIDTH - MARGIN * 2 - 60, ellipsis: true });
    doc.text(`Page ${index + 1} of ${range.count}`, PAGE_WIDTH - MARGIN - 58, PAGE_HEIGHT - 35, {
      width: 58,
      align: 'right',
    });
  }
  return doc;
}

module.exports = { renderPdf };
