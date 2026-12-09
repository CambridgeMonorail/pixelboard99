import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('midnight-contract.ts', import.meta.url), 'utf8');
const { MidnightContract } = runInNewContext(stripTypeScriptTypes(source) + '\n;({ MidnightContract });');

test('the approved source is still four seconds slow at midnight', () => {
  const contract = new MidnightContract();
  contract.advanceTo(12000);
  assert.equal(contract.remaining, 0);
  assert.equal(contract.board, 4);
  assert.equal(contract.result, 'late');
});

test('a backup change blanks the board for three seconds and can miss midnight', () => {
  const early = new MidnightContract();
  early.disconnectConfetti();
  early.advanceTo(9000);
  early.selectBackup();
  early.advanceTo(11999);
  assert.equal(early.board, null);
  early.advanceTo(12000);
  assert.equal(early.board, 0);
  assert.equal(early.result, 'on-time');

  const late = new MidnightContract();
  late.advanceTo(9001);
  late.selectBackup();
  late.advanceTo(12000);
  assert.equal(late.board, null);
  assert.equal(late.result, 'blank');
});

test('manual control can rescue an input change or declare midnight early', () => {
  for (const [lastStep, outcome] of [[12000, 'on-time'], [11999, 'early']]) {
    const contract = new MidnightContract();
    contract.advanceTo(11000);
    contract.selectBackup();
    contract.selectManual();
    assert.equal(contract.board, 5);
    for (let step = 0; step < 4; step++) contract.advanceManual();
    contract.advanceTo(lastStep);
    contract.advanceManual();
    contract.advanceTo(12000);
    assert.equal(contract.result, outcome);
  }
});


test('the confetti motor can kill the backup signal and disconnecting it restores the clock', () => {
  const contract = new MidnightContract();
  contract.selectBackup();
  contract.advanceTo(6999);
  assert.equal(contract.board, 6);
  contract.advanceTo(7000);
  assert.equal(contract.board, null);
  contract.disconnectConfetti();
  assert.equal(contract.board, 5);
  contract.advanceTo(12000);
  assert.equal(contract.result, 'on-time');

  const unattended = new MidnightContract();
  unattended.selectBackup();
  unattended.advanceTo(12000);
  assert.equal(unattended.result, 'no-signal');
});
