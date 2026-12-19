// Package the built Vite review page for a direct file:// handoff.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { rollup } from 'rollup';

const root = resolve('dist/docs');
const daily = process.argv.includes('--daily');
const replay = daily || process.argv.includes('--replay');
const compare = replay || process.argv.includes('--compare');
const html = readFileSync(resolve(root, compare ? 'composition-study.html' : 'botanical-lab.html'), 'utf8');
const entry = html.match(/<script type="module"[^>]* src="([^"]+)"><\/script>/);
if (!entry) throw new Error('Build the review page with npm run build:vercel first.');
const build = await rollup({ input: resolve(root, entry[1]) });
const { output } = await build.generate({ format: 'iife', inlineDynamicImports: true });
await build.close();
const document = html.replace('<body>', daily ? '<body data-daily>' : replay ? '<body data-replay>' : '<body>').replace(entry[0], '').replace(/<link rel="modulepreload"[^>]*>/g, '')
  .replace('</body>', () => '<script>' + output[0].code.replace(/<\/script/gi, '<\\/script') + '</script></body>');
const file = resolve('.codex/runtime', daily ? 'DailyFlora-Daily.html' : replay ? 'DailyFlora-Replay.html' : compare ? 'DailyFlora-Compare.html' : 'DailyFlora-Botanical.html');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, document);
console.log(file);
