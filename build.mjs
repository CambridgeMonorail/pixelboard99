import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const scripts = ['simulation.ts', 'renderer.ts', 'controls.ts'].map(name =>
  stripTypeScriptTypes(read(name), { mode: 'strip' })
);
const shell = read('shell.html');
writeFileSync(new URL('index.html', import.meta.url),
  shell.replace('/* PIXELBOARD_SOURCES */', () => scripts.join('\n;\n').replace(/<\/script/gi, '<\\/script')));
