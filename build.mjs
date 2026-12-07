import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
function build(template, output, sources) {
  const scripts = sources.map(name => stripTypeScriptTypes(read(name), {mode: 'strip'}));
  const source = template === 'bench.html' ? read(template).replace('TITLE_ART_DATA',
    () => 'data:image/jpeg;base64,' + readFileSync(new URL('assets/retail-park.jpg', import.meta.url)).toString('base64')) : read(template);
  const html = source.replace('/* GAME_SOURCES */', () =>
    scripts.join('\n;\n').replace(/[ \t]+$/gm, '').replace(/<\/script/gi, '<\\/script'));
  writeFileSync(new URL(output, import.meta.url), html);
}
build('shell.html', 'estate.html', ['simulation.ts', 'renderer.ts', 'controls.ts']);
build('bench.html', 'index.html', ['simulation.ts', 'renderer.ts', 'bench-contract.ts', 'bench-ui.ts']);
build('station.html', 'platform-indifference.html', ['station-contract.ts', 'station.ts']);
