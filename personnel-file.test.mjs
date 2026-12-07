import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const src = stripTypeScriptTypes(readFileSync(new URL('personnel-file.ts',import.meta.url),'utf8'));
const load = localStorage => runInNewContext(src+'\n;({readPersonnel,keepPersonnelResult});',{localStorage});

test('a replay keeps the best certificate and pools distinctions from passing runs', () => {
  const store = new Map();
  const storage = {getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)};
  const first = load(storage);
  first.keepPersonnelResult('bench',{passed:true,cash:940,passengers:41,distinctions:['cash']});
  first.keepPersonnelResult('bench',{passed:true,cash:820,passengers:11,distinctions:['service']});
  first.keepPersonnelResult('bench',{passed:false,cash:1200,passengers:0,distinctions:[]});
  const next = load(storage);
  const record = next.readPersonnel('bench');
  assert.equal(record.best.passengers,11);
  assert.deepEqual([...record.earned],['cash','service']);
  assert.equal(next.readPersonnel('station'),null);
  next.keepPersonnelResult('station',{passed:true,cash:30,passengers:24,distinctions:['joint']});
  assert.equal(next.readPersonnel('station').best.passengers,24);
});

test('corrupt or unavailable storage leaves the register usable', () => {
  const file = load({getItem:()=>'{',setItem:()=>{throw Error('Blocked');}});
  assert.equal(file.readPersonnel('station'),null);
  assert.equal(file.keepPersonnelResult('station',{passed:true,cash:30,passengers:24,distinctions:[]}),false);
});
