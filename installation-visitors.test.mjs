import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('installation-visitors.ts', import.meta.url), 'utf8');
const Crowd = runInNewContext(stripTypeScriptTypes(source) + '\n;InstallationCrowd');

function advance(crowd, seconds, signs, delivery = false) {
  for (let tick = 0; tick < seconds*20; tick++) crowd.step(.05, signs, delivery);
}

test('people wait for a sign, continue after reading it, and resume after restoration', () => {
  const crowd = new Crowd();
  advance(crowd, 8, [false,false,false,false]);
  assert.equal(crowd.visitors.filter(person => person.route === 1 && person.phase === 'waiting').length, 3);
  assert.equal(crowd.reached[1], 0);
  advance(crowd, .2, [false,true,false,false]);
  assert(crowd.visitors.some(person => person.route === 1 && person.phase === 'following'));
  advance(crowd, 2, [false,false,false,false]);
  assert.equal(crowd.reached[1], 3);
  advance(crowd, 10, [false,false,false,false]);
  assert.equal(crowd.visitors.filter(person => person.route === 1 && person.phase === 'waiting').length, 3);
});

test('a delivery-gate advert draws drivers while the opening guests wait', () => {
  const crowd = new Crowd();
  advance(crowd, 10, [false,false,false,true], true);
  assert(crowd.reached[3] > 0);
  assert.equal(crowd.reached[2], 0);
  assert.equal(crowd.visitors.filter(person => person.route === 2 && person.phase === 'waiting').length, 2);
});

test('a relocation requires fresh arrivals from its new site', () => {
  const crowd = new Crowd();
  advance(crowd, 8, [false,false,false,false]);
  advance(crowd, .2, [false,true,false,false]);
  crowd.resetAudience(1);
  advance(crowd, 2, [false,false,false,false]);
  assert.equal(crowd.reached[1], 0);
  advance(crowd, 13, [false,true,false,false]);
  assert(crowd.reached[1] >= 2);
});
