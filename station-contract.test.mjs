import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = readFileSync(new URL('station-contract.ts',import.meta.url),'utf8');
const StationContract = runInNewContext(stripTypeScriptTypes(source) + '\n;StationContract');

test('publication timing and junction hire trade cash against passengers reaching the train', () => {
  const outcomes = [];
  for (const strategy of ['wait','interrupt','junction']) {
    const station = new StationContract();
    station.publish('entrance');
    if (strategy === 'interrupt') assert(station.publish('concourse'));
    if (strategy === 'junction') {
      assert(station.hireJunction());
      assert.equal(station.junctionOn,false);
      assert.equal(station.hireJunction(),false);
    }
    while (!station.closed) {
      if (station.elapsed === 12 && strategy === 'wait') assert(station.publish('concourse'));
      station.tick();
    }
    assert.equal(station.directed + station.missed,12);
    assert.equal(station.publish('concourse'),false);
    outcomes.push([station.directed,station.cash]);
  }
  assert.deepEqual(outcomes,[[9,60],[12,40],[12,30]]);
});

test('ignoring the earlier entrance arrivals puts them on the old platform', () => {
  const station = new StationContract();
  station.publish('concourse');
  while (station.elapsed < 4) station.tick();
  assert.equal(station.missed,2);
  assert.equal(station.directed,0);
  assert.equal(station.refunded,20);
});
