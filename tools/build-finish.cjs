const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { SourceMapConsumer } = require('source-map');
const {
  SITE_STATE,
  writeJsonAtomic,
  stripSourceMappingURL,
  isUnderSource,
  toPosix,
} = require('./state.cjs');

function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function sourceKey(mapFile, source) {
  if (!source) return null;
  const relative = toPosix(path.relative(
    process.cwd(),
    path.resolve(path.dirname(mapFile), source),
  ));
  return isUnderSource(relative) ? relative : null;
}

function finishBuild() {
  if (!fs.existsSync('dist')) throw new Error('dist/ is missing; did the bundler run?');

  const files = {};
  for (const name of fs.readdirSync('dist').filter(name => name.endsWith('.js')).sort()) {
    const file = `dist/${name}`;
    const mapFile = `${file}.map`;
    let rawMap;
    try {
      rawMap = fs.readFileSync(mapFile, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw new Error(`missing source map for ${file}; refusing to finish the build`);
      }
      throw error;
    }

    const mappings = [];
    const seen = new Set();
    new SourceMapConsumer(rawMap).eachMapping(point => {
      const source = sourceKey(mapFile, point.source);
      if (!source || point.originalLine == null || point.originalColumn == null) return;
      const key = [source, point.originalLine, point.originalColumn,
        point.generatedLine, point.generatedColumn].join('\0');
      if (seen.has(key)) return;
      seen.add(key);
      mappings.push({
        source,
        originalLine: point.originalLine,
        originalColumn: point.originalColumn,
        line: point.generatedLine,
        column: point.generatedColumn,
      });
    });

    const code = stripSourceMappingURL(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, code);
    files[file] = { hash: hash(code), mappings };
  }

  for (const name of fs.readdirSync('dist').filter(name => name.endsWith('.map'))) {
    fs.rmSync(path.join('dist', name), { force: true });
  }

  writeJsonAtomic(SITE_STATE, { version: 1, files });
}

if (require.main === module) {
  try {
    finishBuild();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { finishBuild };
