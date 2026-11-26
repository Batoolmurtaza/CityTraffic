function escapeCsvCell(value, protectFormula = true) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (protectFormula && /^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvLine(values, textColumns) {
  return `${values.map((value, index) => escapeCsvCell(
    value,
    textColumns ? textColumns[index] !== false : true,
  )).join(',')}\r\n`;
}

module.exports = { escapeCsvCell, csvLine };
