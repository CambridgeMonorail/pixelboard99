import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const script = readFileSync(new URL('bench-contract.ts', import.meta.url), 'utf8');
const { BenchContract, assessNotice, shiftTimeLabel, activeSlot, programmePreview, SHIFT_SECONDS } = runInNewContext(
  stripTypeScriptTypes(script) + '\n;({ BenchContract, assessNotice, shiftTimeLabel, activeSlot, programmePreview, SHIFT_SECONDS });'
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

function finish(contract, manageQueue = false) {
  for (let s = 0; s < SHIFT_SECONDS; s++) {
    if (contract.bookingPending) contract.chooseBooking('advert');
    if (manageQueue && contract.elapsed % 15 === 12) contract.interruptAdvert();
    contract.tick();
    for (const order of contract.orders) {
      if (order.kind === 'windows') contract.recoverWindows(true);
      else if (order.kind === 'rodent') contract.dispatch(order.screen,'protect');
      else {
        contract.calmAdvert = true;
        contract.dispatch(order.screen,'clean');
      }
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
  assert.equal(finish(shared,true).passed,true);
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

test('opening customer and playlist slots respond without consuming contract time', () => {
  const contract = new BenchContract();
  assert.equal(contract.testCustomer().outcome,'wrong');
  contract.programme[0] = 'replacement';
  assert.equal(contract.testCustomer().outcome,'correct');
  assert.equal(contract.elapsed,0);
  assert.deepEqual([-1,0,4.9,5,10,15].map(activeSlot),[0,0,0,1,2,0]);
});

test('three faults demand separate responses and affect the correct assets', () => {
  const contract = new BenchContract();
  contract.buyScreen();
  contract.checkBenchSignal();
  contract.commissionBench();
  for (let s=0; s<45; s++) contract.tick();
  assert.equal(contract.faultFor('entrance').kind,'windows');
  assert.equal(contract.faultFor('bench'),undefined);
  assert.equal(contract.dispatch('entrance','patch'),false);
  assert.equal(contract.recoverWindows(true),true);
  for (let s=45; s<120; s++) contract.tick();
  assert.equal(contract.faultFor('entrance').kind,'rodent');
  assert.equal(contract.faultFor('bench').kind,'rodent');
  assert.equal(contract.dispatch('bench','clean'),false);
  assert.equal(contract.dispatch('entrance','protect'),true);
  assert.equal(contract.serviceCharges,110);
  for (let s=120; s<132; s++) contract.tick();
  assert.equal(contract.faultFor('bench'),undefined);
  assert.equal(contract.protectedRun,true);
  for (let s=132; s<190; s++) contract.tick();
  assert.equal(contract.faultFor('entrance').kind,'spill');
  assert.equal(contract.faultFor('bench'),undefined);
  assert.equal(contract.dispatch('entrance','clean'),true);
  assert.equal(contract.serviceCharges,175);
});

test('the advert attracts two watchers but leaves the collection customer without directions', () => {
  const ad = programmePreview('paid');
  const directions = programmePreview('replacement');
  assert.equal(ad.filter(person => person.watches > 0).length,2);
  assert.equal(ad.reduce((total, person) => total + person.watches,0),6);
  assert.equal(ad.filter(person => person.misses).length,1);
  assert.equal(programmePreview('paid',true)[0].watches,2);
  assert.equal(directions.filter(person => person.directed).length,1);
  assert.equal(directions.filter(person => person.misses).length,0);
});

test('the bakery ticket charges once and preserves the running playlist and clock', () => {
  for (const [action, cost] of [['interrupt', 20], ['shared', 45], ['install', 75]]) {
    const shift = new BenchContract();
    const original = [...shift.programme];
    assert.equal(shift.redirectBakeryQueue(action), true);
    assert.equal(shift.redirectBakeryQueue(action), false);
    assert.equal(shift.bakeryResolution, action);
    assert.equal(shift.cash, 850 - cost);
    assert.equal(shift.elapsed, 0);
    assert.deepEqual([...shift.programme], original);
  }
});

test('Millennium testing trades £40 for avoiding the Windows outage', () => {
  for (const paidTest of [true, false]) {
    const shift = new BenchContract();
    assert.equal(shift.answerMillennium(paidTest), false);
    while (shift.elapsed < 15) shift.tick();
    const cash = shift.cash;
    assert.equal(shift.answerMillennium(paidTest), true);
    assert.equal(shift.answerMillennium(paidTest), false);
    assert.equal(shift.cash, cash - (paidTest ? 40 : 0));
    while (shift.elapsed < 45) shift.tick();
    assert.equal(shift.orders.some(order => order.kind === 'windows'), !paidTest);
  }
});

test('bakery fallback directs customers during a shared cable outage', () => {
  for (const choice of ['install', 'shared', 'interrupt']) {
    const shift = new BenchContract();
    shift.redirectBakeryQueue(choice);
    while (shift.elapsed < 15) shift.tick();
    shift.answerMillennium(true);
    while (shift.elapsed < 122) shift.tick();
    assert.equal(shift.cableDowntime, 3);
    assert.equal(shift.bakeryMissed, choice === 'install' ? 0 : 1);
    assert.equal(shift.placeTemporaryArrow(), choice !== 'install');
    assert.equal(shift.dispatch('entrance','protect'), true);
    while (shift.visit) shift.tick();
    assert.equal(shift.temporaryArrow,false);
    assert.equal(shift.protectedRun,true);
    assert.equal(shift.bakeryDirected,choice === 'install' ? 4 : 2);
    assert.equal(shift.report().checks.at(-1).met, choice === 'install');
  }
});

test('dispatching the temporary arrow promptly keeps the cheaper site within tolerance', () => {
  const shift = new BenchContract();
  shift.redirectBakeryQueue('shared');
  while (shift.elapsed < 15) shift.tick();
  shift.answerMillennium(true);
  while (shift.elapsed < 120) shift.tick();
  assert.equal(shift.placeTemporaryArrow(), true);
  assert.equal(shift.temporaryArrow, false);
  assert.equal(shift.dispatch('entrance','protect'), true);
  while (shift.visit) shift.tick();
  assert.equal(shift.bakeryMissed,1);
  assert.equal(shift.report().checks.at(-1).met,true);
});

test('a live advert interruption serves the queue at the cost of remaining views', () => {
  const shared = new BenchContract();
  const interrupted = new BenchContract();
  for (const shift of [shared,interrupted]) {
    shift.programme = ['replacement','paid','paid'];
    while (shift.elapsed < 11) shift.tick();
    assert.equal(shift.collectionQueue.length,3);
  }
  const planned = JSON.stringify(interrupted.trial());
  assert.equal(interrupted.interruptAdvert(),true);
  assert.equal(interrupted.interruptAdvert(),false);
  assert.equal(JSON.stringify(interrupted.trial()),planned);
  while (shared.elapsed < 15) {
    shared.tick();
    interrupted.tick();
  }
  assert.equal(interrupted.collectionQueue.length,0);
  assert(interrupted.queueLeft < shared.queueLeft);
  assert.equal(shared.advertReceipts - interrupted.advertReceipts,interrupted.foregoneReceipts);
  assert(interrupted.foregoneReceipts > 0);
});

test('a commissioned directions display serves the queue while entrance adverts run', () => {
  const shift = new BenchContract();
  shift.programme = ['paid','paid','paid'];
  shift.buyScreen();
  shift.checkBenchSignal();
  shift.commissionBench();
  shift.benchProgramme = ['replacement','replacement','replacement'];
  while (shift.elapsed < 15) shift.tick();
  assert.equal(shift.collectionQueue.length,0);
  assert.equal(shift.queueDirected,8);
  assert.equal(shift.queueLeft,0);
  assert(shift.advertReceipts > 0);
});

test('optional distinctions reward three different ways to manage the same shift', () => {
  const runs = ['passive','active','dedicated'].map(strategy => {
    const shift = new BenchContract();
    shift.programme = ['replacement','paid','paid'];
    if (strategy === 'dedicated') {
      shift.buyScreen();
      shift.checkBenchSignal();
      shift.commissionBench();
      shift.programme = ['paid','paid','paid'];
      shift.benchProgramme = ['replacement','replacement','replacement'];
    }
    while (!shift.closed) {
      if (shift.millennium === 'pending') shift.answerMillennium(true);
      for (const order of shift.orders) {
        if (order.kind === 'rodent') shift.dispatch(order.screen,'protect');
        if (order.kind === 'spill') {
          shift.dispatch(order.screen,'clean');
          shift.calmAdvert = true;
        }
      }
      if (shift.bookingPending) shift.chooseBooking(strategy === 'active' ? 'directions' : 'advert');
      if (strategy === 'active' && shift.elapsed % 15 === 12) shift.interruptAdvert();
      shift.tick();
    }
    return shift;
  });
  const [passive,active,dedicated] = runs;
  assert.equal(passive.report().passed,false);
  assert(passive.queueLeft > 30);
  assert.equal(active.report().passed,true);
  assert.equal(dedicated.report().passed,true);
  assert.equal(passive.report().distinctions.service,false);
  assert.equal(active.report().distinctions.service,true);
  assert.equal(dedicated.report().distinctions.service,true);
  assert(active.cash > dedicated.cash);
});

test('bookings override one entrance slot and can be refunded only once', () => {
  const shift = new BenchContract();
  shift.programme = ['replacement','replacement','safety'];
  while (shift.elapsed < 60) shift.tick();
  shift.recoverWindows(true);
  assert.equal(shift.activeNotice('entrance',60,true),'paid');
  assert.equal(shift.activeNotice('entrance',60),'replacement');
  assert.equal(shift.interruptAdvert(),false);
  const cash = shift.cash;
  assert.equal(shift.chooseBooking('directions'),true);
  assert.equal(shift.chooseBooking('directions'),false);
  assert.equal(shift.cash,cash - 12);
  assert.equal(shift.bookingRefunds,12);
  assert.equal(shift.activeNotice('entrance',64,true),'replacement');
  assert.equal(shift.activeNotice('entrance',65,true),'replacement');
  assert.equal(shift.activeNotice('entrance',70,true),'safety');
});
