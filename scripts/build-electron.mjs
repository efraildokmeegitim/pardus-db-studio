import * as esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';

const outDir = path.resolve(process.cwd(), 'dist-electron');
fs.mkdirSync(outDir, { recursive: true });

const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  sourcemap: true,
  external: ['electron', 'node:sqlite'],
  logLevel: 'info',
};

await Promise.all([
  esbuild.build({
    ...common,
    entryPoints: ['electron/main.ts'],
    outfile: 'dist-electron/main.js',
    format: 'cjs',
  }),
  esbuild.build({
    ...common,
    entryPoints: ['electron/preload.ts'],
    outfile: 'dist-electron/preload.js',
    format: 'cjs',
  }),
  esbuild.build({
    ...common,
    entryPoints: ['electron/worker/dbWorker.ts'],
    outfile: 'dist-electron/worker/dbWorker.js',
    format: 'cjs',
  }),
]);
