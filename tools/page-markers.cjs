const SCRIPT_SRC = /<script\s+src\s*=\s*"([\w.-]+)"\s*><\/script\s*>/gi;

function lineColumnAt(text, offset) {
  let line = 1;
  let start = 0;
  for (let index = 0; index < offset; index += 1) {
    if (text.charCodeAt(index) === 10) {
      line += 1;
      start = index + 1;
    }
  }
  return { line, column: offset - start };
}

function offsetAt(text, line, column) {
  let offset = 0;
  let current = 1;
  while (current < line) {
    const next = text.indexOf('\n', offset);
    if (next === -1) throw new Error(`line ${line} is past the end of the script`);
    offset = next + 1;
    current += 1;
  }
  return offset + column;
}

function pageMarkers(html, scripts) {
  const ranges = [];
  let text = '';
  let cursor = 0;
  for (const match of html.matchAll(SCRIPT_SRC)) {
    const name = match[1];
    const script = scripts.get(name);
    if (!script) throw new Error(`missing script ${name}`);
    const start = match.index;
    text += html.slice(cursor, start);
    text += '<script>';
    const contentStart = text.length;
    text += script.code;
    ranges.push({ start: contentStart, script });
    text += '</script>';
    cursor = start + match[0].length;
  }
  text += html.slice(cursor);

  if (/<script\b[^>]*\bsrc\s*=/i.test(text)) {
    throw new Error('a script element still points outside the page');
  }

  const markers = [];
  const seen = new Set();
  for (const { start, script } of ranges) {
    for (const mapping of script.mappings) {
      const offset = start + offsetAt(script.code, mapping.line, mapping.column);
      const { line, column } = lineColumnAt(text, offset);
      const key = [mapping.source, mapping.originalLine, mapping.originalColumn,
        line, column].join('\0');
      if (seen.has(key)) continue;
      seen.add(key);
      markers.push({
        source: mapping.source,
        originalLine: mapping.originalLine,
        originalColumn: mapping.originalColumn,
        line,
        column,
      });
    }
  }

  return { text, scripts: ranges.map(range => range.script), markers };
}

module.exports = { pageMarkers, lineColumnAt, offsetAt };
