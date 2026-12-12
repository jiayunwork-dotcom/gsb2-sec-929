import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  makeWorkspace,
  removeWorkspace,
  writeBundle,
  writePage,
  runTool,
  locate,
  readState,
  repoRoot,
} from '../test-support/workspace.mjs';

const SAMPLE = 'export function threads(cm, density, shrink) {\n'
  + '  if (!(cm > 0 && density > 0 && shrink >= 0 && shrink < 100)) return null;\n'
  + '  return Math.ceil(cm * density * 100 / (100 - shrink));\n'
  + '}\n';

// A minified-looking bundle whose generated columns are easy to recognise.
const CODE = '!function(){var count=0;count++,count++,count++}();';

const MAPPINGS = [
  { column: 4, originalLine: 3, originalColumn: 0 },
  { column: 9, originalLine: 3, originalColumn: 5 },
  { column: 17, originalLine: 3, originalColumn: 15 },
  { column: 19, originalLine: 3, originalColumn: 17 },
  { column: 21, originalLine: 3, originalColumn: 19 },
  { column: 24, originalLine: 3, originalColumn: 22 },
  { column: 30, originalLine: 3, originalColumn: 28 },
  { column: 40, originalLine: 3, originalColumn: 36 },
];

function makePairWorkspace() {
  const root = makeWorkspace();
  writeBundle(root, 'warp', {
    code: CODE,
    mappings: MAPPINGS,
    sources: { '../src/measure.mjs': SAMPLE, '../src/card.mjs': '// card\n' },
  });
  writeBundle(root, 'weft', {
    code: CODE,
    mappings: MAPPINGS.map(mapping => ({ ...mapping, column: mapping.column + 1 })),
    sources: { '../src/measure.mjs': SAMPLE },
  });
  writePage(root, 'warp.html',
    '<!doctype html><html lang="zh"><meta charset="utf-8"><title>整经卡</title>\n'
    + '<h1>🧶 整经卡</h1><section id="warp"></section>'
    + '<script src="warp.umd.js"></script></html>\n');
  writePage(root, 'weft.html',
    '<!doctype html><meta charset="utf-8"><title>投梭卡</title>\n'
    + '\n<section id="weft"></section><script src="weft.umd.js"></script>\n</html>\n');
  writePage(root, 'pair.html',
    '<!doctype html><meta charset="utf-8"><title>杯垫用线 🧶</title>\n'
    + '<h1>🧶 杯垫用线</h1>\n<section id="warp"></section>\n'
    + '<section id="weft"></section>\n'
    + '<script src="warp.umd.js"></script><script src="weft.umd.js"></script>\n</html>\n');
  return root;
}

function build(root) {
  const result = runTool(root, 'build-finish.cjs');
  assert.equal(result.status, 0, result.stderr);
  return result;
}

function exportFolio(root) {
  return runTool(root, 'folio.cjs');
}

function renderedSheet(root, page, scriptName) {
  const html = fs.readFileSync(path.join(root, 'dist', page), 'utf8');
  const read = name => fs.readFileSync(path.join(root, 'dist', `${name}.umd.js`), 'utf8')
    .replace(/^\/\/# sourceMappingURL=.*\n?$/m, '');
  let rendered = '';
  let cursor = 0;
  let start = -1;
  for (const match of html.matchAll(/<script src="([\w.-]+)"><\/script>/g)) {
    const name = match[1].slice(0, -'.umd.js'.length);
    const code = read(name);
    rendered += html.slice(cursor, match.index);
    if (name === scriptName) start = rendered.length + '<script>'.length;
    rendered += `<script>${code}</script>`;
    cursor = match.index + match[0].length;
  }
  rendered += html.slice(cursor);
  assert.notEqual(start, -1, `page ${page} has no ${scriptName} script`);
  return { rendered, start };
}

function positionsIn(root, page, scriptName, columns) {
  const { rendered, start } = renderedSheet(root, page, scriptName);
  return columns.map(column => {
    const offset = start + column;
    const before = rendered.slice(0, offset).split('\n');
    return { line: before.length, column: before[before.length - 1].length };
  });
}

describe('production build removes mapping material', () => {
  test('dist keeps no maps, links, or source text', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      const names = fs.readdirSync(path.join(root, 'dist'));
      assert.deepEqual(names.filter(name => name.endsWith('.map')), []);
      for (const name of names.filter(name => name.endsWith('.js'))) {
        const code = fs.readFileSync(path.join(root, 'dist', name), 'utf8');
        assert.doesNotMatch(code, /sourceMappingURL/);
        assert.doesNotMatch(code, /sourcesContent/);
        assert.ok(!code.includes(SAMPLE));
      }
      const state = readState(root, 'site-maps.json');
      assert.ok(state.files['dist/warp.umd.js'].mappings.length > 0);
    } finally {
      removeWorkspace(root);
    }
  });

  test('folio inlines scripts with no links, maps, or source text', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      assert.equal(exportFolio(root).status, 0);
      for (const name of fs.readdirSync(path.join(root, 'folio'))) {
        const html = fs.readFileSync(path.join(root, 'folio', name), 'utf8');
        assert.doesNotMatch(html, /sourceMappingURL/);
        assert.doesNotMatch(html, /sourcesContent/);
        assert.doesNotMatch(html, /<script[^>]+src=/i);
        assert.ok(!html.includes(SAMPLE));
        assert.match(html, /<script>!function/);
      }
    } finally {
      removeWorkspace(root);
    }
  });
});

describe('locate', () => {
  test('reports only website scripts before the first export', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      const { status, output } = locate(root, 'src/measure.mjs', 3);
      assert.equal(status, 0);
      const points = JSON.parse(output);
      assert.equal(points.length, 16);
      assert.ok(points.every(point => point.file.startsWith('dist/')));
      assert.equal(points.filter(point => point.file === 'dist/warp.umd.js').length, 8);
      assert.equal(points.filter(point => point.file === 'dist/weft.umd.js').length, 8);
    } finally {
      removeWorkspace(root);
    }
  });

  test('after export includes each sheet at whole-HTML coordinates', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      assert.equal(exportFolio(root).status, 0);
      const points = JSON.parse(locate(root, 'src/measure.mjs', 3).output);
      assert.equal(points.length, 16 + 8 * 4);

      const warp = points.filter(point => point.file === 'folio/warp.html');
      assert.equal(warp.length, 8);
      assert.deepEqual(
        warp,
        positionsIn(root, 'warp.html', 'warp', MAPPINGS.map(mapping => mapping.column))
          .map(position => ({ ...position, file: 'folio/warp.html' })),
      );

      const pair = points.filter(point => point.file === 'folio/pair.html');
      assert.equal(pair.length, 16);
      const pairExpected = [
        ...positionsIn(root, 'pair.html', 'warp', MAPPINGS.map(mapping => mapping.column))
          .map(position => ({ ...position, file: 'folio/pair.html' })),
        ...positionsIn(root, 'pair.html', 'weft',
          MAPPINGS.map(mapping => mapping.column + 1))
          .map(position => ({ ...position, file: 'folio/pair.html' })),
      ];
      assert.deepEqual(pair, pairExpected);

      // The untouched weft tag was already on its own line; the whole file is
      // still measured from its first character.
      const weft = points.filter(point => point.file === 'folio/weft.html');
      assert.equal(weft.length, 8);
      assert.deepEqual(
        weft,
        positionsIn(root, 'weft.html', 'weft', MAPPINGS.map(mapping => mapping.column + 1))
          .map(position => ({ ...position, file: 'folio/weft.html' })),
      );
    } finally {
      removeWorkspace(root);
    }
  });

  test('only exact original lines count, deduplicated per file/line/column', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      assert.equal(exportFolio(root).status, 0);

      const missing = JSON.parse(locate(root, 'src/measure.mjs', 2).output);
      assert.equal(missing.length, 0, 'no markers exist for line 2');

      const points = JSON.parse(locate(root, 'src/measure.mjs', 3).output);
      const keys = points.map(point => `${point.file}|${point.line}|${point.column}`);
      assert.equal(new Set(keys).size, keys.length);

      const absent = JSON.parse(locate(root, 'src/measure.mjs', 1).output);
      assert.equal(absent.length, 0);
    } finally {
      removeWorkspace(root);
    }
  });

  test('the sample repository yields 7 + 7 website and 7 + 7 + 14 sheet points', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      assert.equal(exportFolio(root).status, 0);
      const points = JSON.parse(locate(root, 'src/measure.mjs', 3).output);
      const counts = {};
      for (const point of points) counts[point.file] = (counts[point.file] || 0) + 1;
      assert.equal(counts['dist/warp.umd.js'], 8);
      assert.equal(counts['dist/weft.umd.js'], 8);
      assert.equal(counts['folio/warp.html'], 8);
      assert.equal(counts['folio/weft.html'], 8);
      assert.equal(counts['folio/pair.html'], 16);
    } finally {
      removeWorkspace(root);
    }
  });

  test('real builds and exports reproduce the course-card counts', () => {
    // Run the real production commands against the checked-in sources and
    // check the documented 7 / 7 / 7 / 7 / 14 split for measure.mjs line 3.
    const root = makeWorkspace();
    try {
      for (const name of ['warp.js', 'weft.js', 'card.mjs', 'measure.mjs']) {
        fs.copyFileSync(path.join(repoRoot, 'src', name), path.join(root, 'src', name));
      }
      for (const name of fs.readdirSync(path.join(repoRoot, 'pages'))) {
        fs.copyFileSync(
          path.join(repoRoot, 'pages', name),
          path.join(root, 'pages', name),
        );
        fs.copyFileSync(
          path.join(repoRoot, 'pages', name),
          path.join(root, 'dist', name),
        );
      }

      const steps = [
        ['node', [path.join(repoRoot, 'node_modules', 'microbundle', 'dist', 'cli.js'),
          'src/warp.js', '-f', 'umd', '-o', 'dist/warp.umd.js', '--name', 'Warp']],
        ['node', [path.join(repoRoot, 'node_modules', 'microbundle', 'dist', 'cli.js'),
          'src/weft.js', '-f', 'umd', '-o', 'dist/weft.umd.js', '--name', 'Weft']],
      ];
      for (const [command, args] of steps) {
        const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
      }
      build(root);
      assert.equal(exportFolio(root).status, 0);

      const points = JSON.parse(locate(root, 'src/measure.mjs', 3).output);
      const counts = {};
      for (const point of points) counts[point.file] = (counts[point.file] || 0) + 1;
      assert.deepEqual(counts, {
        'dist/warp.umd.js': 7,
        'dist/weft.umd.js': 7,
        'folio/pair.html': 14,
        'folio/warp.html': 7,
        'folio/weft.html': 7,
      });
      assert.equal(points.length, 42);
    } finally {
      removeWorkspace(root);
    }
  });
});

describe('site and sheets move independently', () => {
  test('a rebuilt website changes only website positions until the next export', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      assert.equal(exportFolio(root).status, 0);
      const before = JSON.parse(locate(root, 'src/measure.mjs', 3).output);

      // Rebuild the same source with a different bundle layout (as a changed
      // formula would produce), without re-exporting the sheets.
      writeBundle(root, 'warp', {
        code: '!function(){var pad=0;var count=0;count++,count++,count++}();',
        mappings: MAPPINGS.map(mapping => ({ ...mapping, column: mapping.column + 10 })),
        sources: { '../src/measure.mjs': SAMPLE },
      });
      writeBundle(root, 'weft', {
        code: '!function(){var pad=0;var count=0;count++,count++,count++}();',
        mappings: MAPPINGS.map(mapping => ({ ...mapping, column: mapping.column + 11 })),
        sources: { '../src/measure.mjs': SAMPLE },
      });
      build(root);

      const afterBuild = JSON.parse(locate(root, 'src/measure.mjs', 3).output);
      const site = afterBuild.filter(point => point.file.startsWith('dist/'));
      const sheets = afterBuild.filter(point => point.file.startsWith('folio/'));
      assert.ok(site.some(point => !before.some(old => old.file === point.file
        && old.line === point.line && old.column === point.column)));
      assert.deepEqual(
        sheets,
        before.filter(point => point.file.startsWith('folio/')),
      );

      assert.equal(exportFolio(root).status, 0);
      const afterExport = JSON.parse(locate(root, 'src/measure.mjs', 3).output)
        .filter(point => point.file.startsWith('folio/'));
      assert.ok(afterExport.some(point => !sheets.some(old => old.file === point.file
        && old.line === point.line && old.column === point.column)));
    } finally {
      removeWorkspace(root);
    }
  });

  test('a missing script makes export fail and keeps the last batch', () => {
    const root = makePairWorkspace();
    try {
      build(root);
      assert.equal(exportFolio(root).status, 0);
      const sheetBefore = fs.readFileSync(path.join(root, 'folio', 'pair.html'), 'utf8');
      const pointsBefore = locate(root, 'src/measure.mjs', 3).output;

      fs.rmSync(path.join(root, 'dist', 'weft.umd.js'));
      const failed = exportFolio(root);
      assert.notEqual(failed.status, 0);
      assert.match(failed.stderr, /weft\.umd\.js/);
      assert.equal(
        fs.readFileSync(path.join(root, 'folio', 'pair.html'), 'utf8'),
        sheetBefore,
      );
      assert.equal(locate(root, 'src/measure.mjs', 3).output, pointsBefore);

      // Restoring the script makes the previous batch's positions available
      // again without needing a new export.
      writeBundle(root, 'warp', {
        code: CODE,
        mappings: MAPPINGS,
        sources: { '../src/measure.mjs': SAMPLE },
      });
      writeBundle(root, 'weft', {
        code: CODE,
        mappings: MAPPINGS.map(mapping => ({ ...mapping, column: mapping.column + 1 })),
        sources: { '../src/measure.mjs': SAMPLE },
      });
      build(root);
      assert.equal(locate(root, 'src/measure.mjs', 3).output, pointsBefore);
    } finally {
      removeWorkspace(root);
    }
  });
});
