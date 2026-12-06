import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const script = readFileSync(new URL('bench-contract.ts', import.meta.url), 'utf8');
const { BenchContract, assessNotice, shiftTimeLabel, SHIFT_SECONDS } = runInNewContext(
  stripTypeScriptTypes(script) + '\n;({ BenchContract, assessNotice, shiftTimeLabel, SHIFT_SECONDS });'
);

test('notices follow the audience and placement rules', () => {
  const table = {
    'waiting,entrance': ['correct', 'wrong', 'paid', 'pass'],
    'waiting,bench': ['correct', 'wrong', 'wrong', 'pass'],
    'shopping,entrance': ['pass', 'pass', 'paid', 'pass'],
    'shopping,bench': ['pass', 'pass', 'paid', 'pass']
  };
  for (const [key, expected] of Object.entries(table)) {
    const [audience, position] = key.split(',');
    for (const [i, notice] of ['replacement','original','paid','safety'].entries()) {
      assert.equal(assessNotice(audience,notice,position), expected[i]);
    }
  }
});

function finish(contract) {
  for (let s = 0; s < SHIFT_SECONDS; s++) {
    contract.tick();
    for (const order of contract.orders) {
      if (order.kind === 'cache') contract.refresh(order.screen);
      else contract.dispatch(order.screen);
    }
  }
  return contract.report();
}

test('stock programme fails and a preview does not consume time, funds or views', () => {
  const contract = new BenchContract();
  const before = JSON.stringify(contract);
  assert(contract.trial().wrong > 0);
  assert.equal(JSON.stringify(contract), before);
  assert.equal(finish(contract).passed, false);
  const closed = JSON.stringify(contract);
  contract.tick();
  assert.equal(JSON.stringify(contract), closed);
});

test('shared airtime and a separate bench display can both win', () => {
  const shared = new BenchContract();
  shared.programme = ['replacement','paid','paid'];
  assert.equal(finish(shared).passed,true);
  const split = new BenchContract();
  assert.equal(split.buyScreen(),true);
  assert.equal(split.buyScreen(),false);
  assert.equal(split.cash,400);
  assert.equal(split.commissionBench(),false);
  assert(split.sample(0).every(item => item.screen === 'entrance'));
  assert.equal(split.checkBenchSignal(),true);
  assert.equal(split.commissionBench(),true);
  assert.equal(split.sample(0)[1].screen,'bench');
  split.programme = ['paid','paid','paid'];
  assert.equal(finish(split).passed,true);
  assert(split.counts.paid > shared.counts.paid);
  assert(shared.cash > split.cash);
});

test('the shift clock clamps and pads the display', () => {
  assert.deepEqual([300, 61, 9.9, -1].map(shiftTimeLabel), ['05:00','01:01','00:09','00:00']);
});

test('cache and input faults require different actions and affect the programme', () => {
  const contract = new BenchContract();
  contract.programme = ['replacement','replacement','replacement'];
  for (let s=0; s<45; s++) contract.tick();
  assert.equal(contract.orders[0].kind,'cache');
  assert(contract.last.some(view => view.outcome === 'wrong'));
  assert.equal(contract.refresh('bench'),false);
  assert.equal(contract.refresh('entrance'),true);
  for (let s=45; s<145; s++) contract.tick();
  assert.equal(contract.orders[0].kind,'input');
  assert(contract.last.every(view => view.outcome === 'pass'));
  assert.equal(contract.refresh('entrance'),false);
  assert.equal(contract.dispatch('bench'),false);
  const before = contract.cash;
  assert.equal(contract.dispatch('entrance'),true);
  assert.equal(contract.dispatch('entrance'),false);
  assert.equal(contract.cash,before-65);
  for (let s=0; s<11; s++) contract.tick();
  assert.equal(contract.orders.length,1);
  contract.tick();
  assert.equal(contract.orders.length,0);
  assert.equal(contract.visits,1);
});
