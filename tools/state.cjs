const fs = require('node:fs');
const path = require('node:path');

const STATE_DIR = '.build';
const SITE_STATE = path.join(STATE_DIR, 'site-maps.json');
const FOLIO_STATE = path.join(STATE_DIR, 'folio-maps.json');

function toPosix(file) {
  return file.split(path.sep).join('/');
}

function isUnderSource(relative) {
  return relative === 'src' || relative.startsWith('src/');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(value)}\n`);
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function stripSourceMappingURL(code) {
  return code
    .replace(/^[ \t]*\/\/[#@][ \t]*sourceMappingURL=[^\r\n]*(?:\r?\n)?/gm, '')
    .replace(/\/\*[#@][ \t]*sourceMappingURL=[\s\S]*?\*\//g, '');
}

function containsSourceMappingURL(text) {
  return /sourceMappingURL/i.test(text);
}

module.exports = {
  STATE_DIR,
  SITE_STATE,
  FOLIO_STATE,
  isUnderSource,
  toPosix,
  readJson,
  writeJsonAtomic,
  stripSourceMappingURL,
  containsSourceMappingURL,
};
