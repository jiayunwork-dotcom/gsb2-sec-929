const fs = require('node:fs');
const { SITE_STATE, FOLIO_STATE, readJson } = require('./state.cjs');

const [source, line] = process.argv.slice(2);
if (!source || !Number.isSafeInteger(Number(line)) || Number(line) < 1) {
  console.error('npm run locate -- <源文件> <行号>');
  process.exit(2);
}
const requested = Number(line);

const site = readJson(SITE_STATE);
if (!site || !site.files) {
  console.error('.build/site-maps.json is missing; run npm run build first');
  process.exit(1);
}
const folio = readJson(FOLIO_STATE);

const points = [];
const seen = new Set();
function report(file, point) {
  if (point.source !== source || point.originalLine !== requested) return;
  const key = [file, point.line, point.column].join('\0');
  if (seen.has(key)) return;
  seen.add(key);
  points.push({ file, line: point.line, column: point.column });
}

for (const [file, record] of Object.entries(site.files)) {
  for (const mapping of record.mappings || []) report(file, mapping);
}
for (const [file, page] of Object.entries(folio && folio.pages ? folio.pages : {})) {
  for (const mapping of page.markers || []) report(file, mapping);
}

console.log(JSON.stringify(points));
