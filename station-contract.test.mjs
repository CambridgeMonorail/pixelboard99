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
  assert.equal(station.missed,0);
  while (station.elapsed < 7) station.tick();
  assert.equal(station.missed,2);
  assert.equal(station.directed,0);
  assert.equal(station.refunded,20);
});

test('first departure choices change which remedies are available for the second', () => {
  const outcomes = [];
  for (const strategy of ['wait','interrupt','junction']) {
    const station = new StationContract();
    station.publish('entrance');
    if (strategy === 'interrupt') station.publish('concourse');
    if (strategy === 'junction') station.hireJunction();
    while (!station.closed) {
      if (station.elapsed === 12 && strategy === 'wait') station.publish('concourse');
      station.tick();
    }
    const carriedCash = station.cash;
    assert(station.nextDeparture());
    assert.equal(station.cash,carriedCash);
    assert.equal(station.boards.entrance,2);
    station.publish('entrance');
    if (strategy === 'wait') assert(station.publish('concourse'));
    if (strategy === 'interrupt') {
      assert.equal(station.publish('concourse'),false);
      assert(station.hireJunction());
    }
    if (strategy === 'junction') {
      assert.equal(station.junction.platform,2);
      assert(station.updateJunction());
    }
    while (!station.closed) station.tick();
    assert(station.final);
    outcomes.push([station.outcomes[0].directed,station.directed,station.cash]);
  }
  assert.deepEqual(outcomes,[[9,12,15],[12,11,10],[12,12,30]]);
});

test('an uncorrected junction sends people to the previous platform even after a board update', () => {
  const station = new StationContract();
  station.hireJunction();
  while (!station.closed) station.tick();
  station.nextDeparture();
  station.publish('entrance');
  while (station.elapsed < 5) station.tick();
  assert.equal(station.missed,1);
  assert(station.switchOffJunction());
  assert(!station.junctionOn);
  assert(station.updateJunction());
  while (station.elapsed < 9) station.tick();
  assert.equal(station.directed,1);
});

test('correcting a board leaves the old queue alone until an announcement recalls it', () => {
  const station = new StationContract();
  while (station.elapsed < 5) station.tick();
  assert.equal(station.wrongQueue,1);
  station.publish('entrance');
  assert.equal(station.wrongQueue,1);
  assert(station.recallQueue());
  assert.equal(station.cash,40);
  assert.equal(station.crossingCount,1);
  assert.equal(station.directed,0);
  assert.equal(station.recallQueue(),false);
  while (station.elapsed < 9) station.tick();
  assert.equal(station.rescued,1);
  assert.equal(station.crossingCount,0);
  assert.equal(station.wrongQueue,1);
});

test('a late announcement moves passengers but misses the departure', () => {
  const station = new StationContract();
  while (station.elapsed < 25) station.tick();
  const missedBefore = station.missed;
  assert(station.recallQueue());
  assert.equal(station.cash,60);
  while (!station.closed) station.tick();
  assert.equal(station.rescued,0);
  assert.equal(station.outcomes[0].crossing,missedBefore);
  assert.equal(station.outcomes[0].missed,12);
});

test('waiting out the second advert only leaves room to recall part of the crowd', () => {
  const station = new StationContract();
  station.publish('entrance');
  while (station.elapsed < 12) station.tick();
  station.publish('concourse');
  assert(station.recallQueue());
  while (!station.closed) station.tick();
  assert.equal(station.directed,11);
  assert(station.nextDeparture());
  station.publish('entrance');
  while (station.elapsed < 24) station.tick();
  assert.equal(station.wrongQueue,7);
  assert.equal(station.recallEstimate,7);
  assert.equal(station.recallCanMakeIt,2);
  station.publish('concourse');
  assert(station.recallQueue());
  while (!station.closed) station.tick();
  assert.equal(station.rescued,2);
  assert.equal(station.directed,7);
  assert.equal(station.outcomes[1].crossing,5);
});

test('the entrance hold keeps arrivals out of platform counts until released', () => {
  const station = new StationContract();
  assert(station.holdEntrance());
  for (let i = 0; i < 4; i++) station.tick();
  assert.equal(station.holdingCount, 2);
  assert(station.advertOn);
  assert.equal(station.directed, 0);
  assert(station.publish('entrance'));
  assert.equal(station.lastRelease, 2);
  for (let i = 0; i < 3; i++) station.tick();
  assert.equal(station.directed, 2);
  assert.equal(station.cash, 60);
});

test('passengers still held or walking at departure count as missed', () => {
  for (const release of [false,true]) {
    const station = new StationContract();
    station.holdEntrance();
    while (station.elapsed < 27) station.tick();
    if (release) station.publish('entrance');
    station.tick();
    const result = station.outcomes[0];
    assert.equal(result.directed + result.missed, 12);
    assert.equal(release ? result.lateRelease : result.held, 6);
    assert(station.nextDeparture());
    assert.equal(station.holdingEntrance, false);
    assert.equal(station.holdingCount, 0);
  }
});
