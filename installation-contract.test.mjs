import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const sources = ['simulation.ts', 'installation-contract.ts'].map(name =>
  stripTypeScriptTypes(readFileSync(new URL(name, import.meta.url), 'utf8'))
);
const { InstallationContract } = runInNewContext(sources.join('\n') + '\n;({InstallationContract});');

function layRun(contract, tiles) {
  for (const [x,y] of tiles) assert.match(contract.lay(x, y, 'tape'), /^Laid/);
}

function commission(contract) {
  for (let count = 0; count < 3; count++) {
    assert.match(contract.mountCurrentScreen(), /^Built/);
    assert.match(contract.signOffCurrentOrder(), /commissioned/);
  }
  assert.equal(contract.clearance, null);
  assert.equal(contract.readyToOpen, false);
  assert(contract.clearDeliveryCrossing());
  assert(!contract.clearDeliveryCrossing());
}

test('a shopfront run survives clearance on the shared budget', () => {
  const contract = new InstallationContract();
  layRun(contract, [[8,9],[9,9],[10,9],[11,9],[11,8],[12,9],[13,9],[13,8],[14,9],[14,8]]);
  commission(contract);
  assert.equal(contract.clearance.removed, false);
  assert.equal(contract.clearance.survived.length, 3);
  assert.equal(contract.readyToOpen, true);
  assert.equal(contract.network.cash, 80);
});

test('a short crossing can go dark and still leave enough money to reroute', () => {
  const contract = new InstallationContract();
  layRun(contract, [[9,8],[10,8],[11,8],[12,8],[13,8],[14,8]]);
  commission(contract);
  assert.equal(contract.clearance.removed, true);
  assert.equal(contract.clearance.dark.length, 3);
  assert.equal(contract.readyToOpen, false);
  assert.match(contract.lay(9, 8, 'tape'), /Facilities/);
  layRun(contract, [[8,9],[9,9],[10,9]]);
  assert.equal(contract.readyToOpen, true);
  assert.equal(contract.network.cash, 90);
  assert.equal(contract.clearance.dark.length, 3);
});

test('the separate parcel feed stays live when the shared crossing goes dark', () => {
  const contract = new InstallationContract();
  layRun(contract, [[9,8],[10,8],[11,8],[12,8],[13,8],[14,8]]);
  layRun(contract, [[8,7],[8,6],[8,5],[9,5],[10,5],[11,5],[12,5],[13,5],[13,6]]);
  commission(contract);
  assert.equal(contract.clearance.survived.join(), 'Parcel collection screen');
  assert.equal(contract.clearance.dark.length, 2);
  layRun(contract, [[8,9],[9,9],[10,9]]);
  assert.equal(contract.readyToOpen, true);
  assert.equal(contract.network.cash, 0);
});

test('the delivery site draws directly from the cabinet and survives the cut', () => {
  const contract = new InstallationContract();
  layRun(contract, [[9,8],[10,8],[11,8],[12,8],[13,8]]);
  for (let i = 0; i < 2; i++) {
    assert.match(contract.mountCurrentScreen(), /^Built/);
    assert.match(contract.signOffCurrentOrder(), /commissioned/);
  }
  assert(contract.selectSite(1));
  assert.match(contract.mountCurrentScreen(), /Online/);
  assert(!contract.selectSite(0));
  assert.match(contract.signOffCurrentOrder(), /commissioned/);
  assert(contract.clearDeliveryCrossing());
  assert.equal(contract.clearance.survived.join(), 'Sponsor screen');
  assert.equal(contract.clearance.dark.length, 2);
});

test('lifting cable returns its cost and respects feed requirements', () => {
  const contract = new InstallationContract();
  const initial = contract.network.cash;
  assert.match(contract.lay(11, 7, 'tape'), /mount clear/);
  assert.match(contract.lay(9, 8, 'tape'), /^Laid/);
  assert.match(contract.lay(10, 8, 'tape'), /^Laid/);
  assert.match(contract.lay(11, 8, 'tape'), /^Laid/);
  assert.match(contract.mountCurrentScreen(), /Online/);
  assert.equal(contract.canSignOff(), true);
  assert.match(contract.lift(9, 8), /£10 returned/);
  assert.equal(contract.network.cash, initial - 295 - 20);
  assert.equal(contract.canSignOff(), false);
  assert.match(contract.lift(9, 8), /no cable/);
  assert.equal(contract.network.cash, initial - 295 - 20);
});

test('conduit on the crossing survives clearance', () => {
  const contract = new InstallationContract();
  assert.match(contract.lay(9, 8, 'conduit'), /^Laid/);
  layRun(contract, [[10,8],[11,8],[12,8],[13,8],[14,8]]);
  commission(contract);
  assert.equal(contract.clearance.removed, false);
  assert.equal(contract.readyToOpen, true);
  assert.equal(contract.network.cash, 70);
});

test('the west walkway trades a short independent feed for a different entrance mount', () => {
  const contract = new InstallationContract();
  assert(contract.selectSite(1));
  const west = contract.currentOrder;
  assert.equal(west.label, 'West walkway');
  assert.equal(contract.previewFeed(west).length, 1);
  layRun(contract, [[8,9]]);
  assert.match(contract.mountCurrentScreen(), /Online/);
  assert(!contract.selectSite(0));
  assert.equal(contract.matchingAudiences[0], true);
});

test('staff-facing placements can be powered without reaching the required audience', () => {
  const contract = new InstallationContract();
  assert(contract.selectSite(2));
  layRun(contract, [[8,9]]);
  assert.match(contract.mountCurrentScreen(), /Online/);
  assert.match(contract.signOffCurrentOrder(), /commissioned/);
  assert.equal(contract.matchingAudiences[0], false);
});

test('a signed-off display can move to a better sightline and reuse its live cable', () => {
  const contract = new InstallationContract();
  assert(contract.selectSite(2));
  layRun(contract, [[8,9]]);
  contract.mountCurrentScreen();
  contract.signOffCurrentOrder();
  const previous = contract.screenAt(contract.orders[0]);
  const before = contract.network.cash;
  assert.equal(contract.feedPlan({x:8,y:10}).tiles.length, 0);
  assert.match(contract.moveScreen(0,1), /existing feed is live/);
  assert.equal(contract.screenAt(contract.orders[0]), previous);
  assert.equal(previous.content, 'balanced');
  assert.equal(contract.network.cash, before-15);
  assert.equal(contract.network.cables.size, 1);
  assert.equal(contract.matchingAudiences[0], true);
  assert.equal(contract.orderIndex, 1);
});

test('moving a sponsor display after clearance preserves its advert but requires a new feed', () => {
  const contract = new InstallationContract();
  layRun(contract, [[8,9],[9,9],[10,9],[11,9],[12,9],[13,9],[13,8],[11,8]]);
  for (let i = 0; i < 2; i++) {
    contract.mountCurrentScreen();
    contract.signOffCurrentOrder();
  }
  assert(contract.selectSite(1));
  contract.mountCurrentScreen();
  contract.signOffCurrentOrder();
  assert(contract.clearDeliveryCrossing());
  assert.match(contract.moveScreen(2,0), /Connect a feed/);
  assert.equal(contract.readyToOpen, false);
  layRun(contract, [[14,8]]);
  assert.equal(contract.readyToOpen, true);
  assert.equal(contract.matchingAudiences[2], true);
});

test('a moved screen leaves a reclaimable tail while the trunk still feeds other screens', () => {
  const contract = new InstallationContract();
  layRun(contract, [[8,9],[9,9],[10,9],[11,9],[11,8],[12,9],[13,9],[13,8],[14,9],[14,8]]);
  commission(contract);
  assert.match(contract.moveScreen(0,1), /existing feed is live/);
  const before = contract.network.cash;
  const safe = contract.previewLift(11,8);
  const risk = contract.previewLift(9,9);
  assert.equal(safe.credit, 10);
  assert.equal(safe.dark.length, 0);
  assert.equal(risk.dark.map(site => site.name).join(), 'Parcel collection screen,Sponsor screen');
  assert(risk.isolated.size > 0);
  assert.equal(contract.network.cash,before);
  assert.equal(contract.readyToOpen,true);
  assert.match(contract.lift(11,8), /£10 returned/);
  assert.equal(contract.network.cash,before+10);
  assert.equal(contract.readyToOpen,true);
});

test('lifting either of two bypass tiles is safe individually and the preview updates after one is removed', () => {
  const contract = new InstallationContract();
  assert.match(contract.lay(9,8,'conduit'), /^Laid/);
  layRun(contract, [[10,8],[11,8],[12,8],[13,8],[14,8],[8,9],[9,9],[10,9]]);
  commission(contract);
  assert.equal(contract.previewLift(9,8).credit,60);
  assert.equal(contract.previewLift(9,8).dark.length,0);
  contract.lift(10,9);
  assert.equal(contract.previewLift(9,8).dark.length,3);
});
