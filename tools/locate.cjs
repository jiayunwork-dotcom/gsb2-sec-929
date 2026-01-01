const fs = require('node:fs');
const path = require('node:path');
const { SourceMapConsumer } = require('source-map');

const [source, line] = process.argv.slice(2);
if (!source || !Number.isSafeInteger(Number(line)) || Number(line) < 1) {
  console.error('npm run locate -- <源文件> <行号>');
  process.exit(2);
}
const points = [];
for (const name of fs.readdirSync('dist').filter(name => name.endsWith('.js'))) {
  const file = `dist/${name}`;
  const map = new SourceMapConsumer(fs.readFileSync(`${file}.map`, 'utf8'));
  map.eachMapping(point => {
    if (point.originalLine !== Number(line) || !point.source) return;
    if (path.resolve('dist', point.source) !== path.resolve(source)) return;
    points.push({ file, line: point.generatedLine, column: point.generatedColumn });
  });
}
console.log(JSON.stringify(points));
