// Builds ../reel-gl.js (one minified, tree-shaken ES module with three.js inside).
// Needs esbuild + three@0.188.0 installed somewhere; set GL_BUILD_DIR to that folder
// (default: the scratch folder the first build used).
//   node gl/build.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const toolDir = process.env.GL_BUILD_DIR || 'C:/Users/Bhavy/AppData/Local/Temp/claude/s/653419575554/scratchpad/gl-build';
const require = createRequire(path.join(toolDir, 'package.json'));
const esbuild = require('esbuild');
const out = path.join(here, '..', 'reel-gl.js');

await esbuild.build({
  entryPoints: [path.join(here, 'src', 'reel-gl.js')],
  bundle: true,
  format: 'esm',
  minify: true,
  treeShaking: true,
  target: ['chrome111', 'firefox115', 'safari16'],
  legalComments: 'eof',
  nodePaths: [path.join(toolDir, 'node_modules')],
  outfile: out,
  logLevel: 'warning'
});

const buf = fs.readFileSync(out);
const gz = zlib.gzipSync(buf, { level: 9 }).length;
console.log(`reel-gl.js ${(buf.length / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip`);
