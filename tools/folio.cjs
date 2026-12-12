const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  SITE_STATE,
  FOLIO_STATE,
  readJson,
  writeJsonAtomic,
  stripSourceMappingURL,
  containsSourceMappingURL,
} = require('./state.cjs');
const { pageMarkers } = require('./page-markers.cjs');

function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!fs.existsSync('dist')) fail('dist/ is missing; run npm run build first');

const site = readJson(SITE_STATE);
if (!site || !site.files) fail('.build/site-maps.json is missing; run npm run build first');

const scripts = new Map();
const present = new Set(fs.readdirSync('dist'));
for (const file of Object.keys(site.files)) {
  if (!present.has(path.basename(file))) {
    fail(`${file} is missing from dist/; refusing to export a partial batch`);
  }
}
for (const name of fs.readdirSync('dist').filter(name => name.endsWith('.js')).sort()) {
  const file = `dist/${name}`;
  const code = stripSourceMappingURL(fs.readFileSync(file, 'utf8'));
  const record = site.files[file];
  if (!record || !record.mappings || record.hash !== hash(code)) {
    fail(`${file} is not the file from the last build; run npm run build first`);
  }
  if (containsSourceMappingURL(code)) {
    fail(`${file} still contains a sourceMappingURL`);
  }
  scripts.set(name, { file, code, mappings: record.mappings });
}

if (scripts.size === 0) fail('dist/ has no scripts to export');

for (const name of fs.readdirSync('dist')) {
  if (name.endsWith('.map')) fail(`refusing to ship source map: dist/${name}`);
}

const sheets = {};
const pages = fs.readdirSync('dist').filter(name => name.endsWith('.html')).sort();
if (pages.length === 0) fail('dist/ has no pages to export');
for (const page of pages) {
  const html = fs.readFileSync(`dist/${page}`, 'utf8');
  if (containsSourceMappingURL(html)) {
    fail(`refusing to ship source map material: dist/${page}`);
  }
  let rendered;
  try {
    rendered = pageMarkers(html, scripts);
  } catch (error) {
    fail(error.message);
  }
  for (const script of rendered.scripts) {
    if (containsSourceMappingURL(script.code)) {
      fail(`refusing to inline source map material into folio/${page}`);
    }
  }
  sheets[page] = {
    text: rendered.text,
    markers: rendered.markers,
    scripts: rendered.scripts.map(script => script.file),
  };
}

fs.rmSync('folio', { recursive: true, force: true });
fs.mkdirSync('folio', { recursive: true });
for (const [page, sheet] of Object.entries(sheets)) {
  fs.writeFileSync(path.join('folio', page), sheet.text);
}

writeJsonAtomic(FOLIO_STATE, {
  version: 1,
  pages: Object.fromEntries(Object.entries(sheets).map(([page, sheet]) => [
    `folio/${page}`,
    { scripts: sheet.scripts, markers: sheet.markers },
  ])),
});
