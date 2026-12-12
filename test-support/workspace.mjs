import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { SourceMapGenerator } = require('source-map');

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tools = ['state.cjs', 'build-finish.cjs', 'folio.cjs', 'locate.cjs', 'page-markers.cjs'];

export function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loom-test-'));
  for (const dir of ['src', 'dist', 'tools', 'folio', 'pages']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  for (const name of tools) {
    fs.copyFileSync(path.join(repoRoot, 'tools', name), path.join(root, 'tools', name));
  }
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  return root;
}

export function removeWorkspace(root) {
  fs.rmSync(root, { recursive: true, force: true });
}

export function writeBundle(root, name, { code, mappings, sources }) {
  const generator = new SourceMapGenerator({ file: `${name}.umd.js` });
  for (const mapping of mappings) {
    generator.addMapping({
      generated: { line: mapping.line ?? 1, column: mapping.column },
      original: { line: mapping.originalLine, column: mapping.originalColumn ?? 0 },
      source: mapping.source ?? '../src/measure.mjs',
    });
  }
  for (const [source, content] of Object.entries(sources ?? {})) {
    generator.setSourceContent(source, content);
  }
  const file = path.join(root, 'dist', `${name}.umd.js`);
  fs.writeFileSync(file, `${code}\n//# sourceMappingURL=${name}.umd.js.map\n`);
  fs.writeFileSync(`${file}.map`, generator.toString());
}

export function writePage(root, page, html) {
  fs.writeFileSync(path.join(root, 'dist', page), html);
}

export function runTool(root, tool, args = []) {
  return spawnSync(process.execPath, [path.join(root, 'tools', tool), ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: path.join(repoRoot, 'node_modules') },
  });
}

export function locate(root, source, line) {
  const result = runTool(root, 'locate.cjs', [source, String(line)]);
  return { status: result.status, output: result.stdout.trim(), error: result.stderr };
}

export function readState(root, name) {
  const file = path.join(root, '.build', name);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
