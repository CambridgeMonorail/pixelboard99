import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('simulation.ts', import.meta.url), 'utf8');
const { Simulation, TICKS_PER_MONTH } = runInNewContext(
  stripTypeScriptTypes(source) + '\n;({ Simulation, TICKS_PER_MONTH });'
);

test('free build continues after the scored estate would close', () => {
  const free = new Simulation('kings', 42, true);
  const challenge = new Simulation('kings');
  for (let tick = 0; tick < 13 * TICKS_PER_MONTH; tick++) {
    free.step();
    challenge.step();
  }
  assert.equal(free.month, 14);
  assert.equal(free.outcome, 'playing');
  assert.equal(challenge.month, 12);
  assert.equal(challenge.outcome, 'lost');
});

test('a free-build screen can exceed its budget and be fault-tested and repaired', () => {
  const free = new Simulation('kings', 42, true);
  assert.match(free.lay(10, 8, 'tape'), /Laid/);
  assert.match(free.build(11, 8, 'wall', 'stick'), /Online/);
  assert(free.cash < 0);
  assert.match(free.testScreenFault(11, 8), /Test fault at tile/);
  assert.equal(free.uptime, 0);
  assert.match(free.repair(11, 8), /Repaired/);
  assert.equal(free.uptime, 100);
});
