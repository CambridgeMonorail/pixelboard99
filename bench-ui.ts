function element<T extends HTMLElement>(id: string): T {
  const target = document.getElementById(id);
  if (!target) throw new Error('Missing ' + id);
  return target as T;
}

const plan = element<HTMLCanvasElement>('plan');
const renderer = new VenueRenderer(plan);
const context = plan.getContext('2d')!;
const clock = element('clock');
const startButton = element<HTMLButtonElement>('start');
const pauseButton = element<HTMLButtonElement>('pause');
const speedButton = element<HTMLButtonElement>('speed');
const buyButton = element<HTMLButtonElement>('buy');
const reportDialog = element<HTMLDialogElement>('report');
const gbp = new Intl.NumberFormat('en-GB', {style:'currency', currency:'GBP', maximumFractionDigits:0});
const entranceDisplay = { x: 6, y: 7 };
const benchDisplay = { x: 11, y: 8 };
const oldBench = { x: 10, y: 9 };
const newBench = { x: 12, y: 9 };

let contract = new BenchContract();
let world = new Simulation();
let running = false;
let practice = false;
let fast = false;
let tested = false;
let inspected:ScreenPosition | null = null;
let practiceSeconds = 0;
let tenths = 0;

const notices: Record<Outcome, string> = {
  correct: 'Customer seated on replacement bench. Previous bench remains in position.',
  wrong: 'Original bench occupied in error. No penalty applies under standing orders.',
  paid: 'Half a Kitchen confirms receipt of the required attention.',
  pass: 'Customer proceeded without requiring a seating determination.'
};

function put(id: string, value: string) { element(id).textContent = value; }

function makeScreen(point: Point): Screen {
  return {...point, kind:'commercial', player:'industrial', content:'balanced', fault:'', connected:true, glare:false};
}

function reset() {
  contract = new BenchContract();
  world = new Simulation();
  world.screens = [makeScreen(entranceDisplay)];
  world.cables.set('7,8','conduit');
  world.cables.set('6,8','conduit');
  running = practice = fast = tested = false;
  tenths = practiceSeconds = 0;
  inspected = null;
  reportDialog.close();
  put('test-result','');
  put('service-feedback','');
  programmeUI();
  render();
}

function programmeUI() {
  const boxes: [ScreenPosition, Programme | null][] = [
    ['entrance',contract.programme], ['bench',contract.benchProgramme]
  ];
  for (const [position, programme] of boxes) {
    const container = element(position);
    container.hidden = !programme;
    container.replaceChildren();
    if (!programme) continue;
    for (const [slot, value] of programme.entries()) {
      const label = document.createElement('label');
      label.textContent = 'Slot ' + (slot + 1);
      const select = document.createElement('select');
      select.setAttribute('aria-label', (position === 'entrance' ? 'Entrance' : 'Bench') + ' slot ' + (slot + 1));
      for (const [key,name] of Object.entries(NOTICES)) select.add(new Option(name,key,false,key === value));
      select.addEventListener('change', () => {
        programme[slot] = select.value as Notice;
        put('test-result','Programme revised. Run another test to see the effect.');
        render();
      });
      label.append(select);
      container.append(label);
    }
  }
  element('bench-now').hidden = !contract.benchProgramme;
  buyButton.hidden = Boolean(contract.benchProgramme);
  put('bench-caption',contract.benchProgramme ? 'Edit the local programme before or after commissioning.' :
    '£450 to put directions at the benches and sell more time at the entrance.');
}

function tag(point: Point, text: string, fill: string, drawSeat: boolean) {
  const [x,y] = renderer.iso(point.x,point.y);
  if (drawSeat) {
    context.fillStyle = '#57483d';
    context.fillRect(x-12,y-5,24,5);
    context.fillRect(x-9,y,3,5);
    context.fillRect(x+7,y,3,5);
    context.fillStyle = fill;
    context.fillRect(x-12,y-7,24,3);
  }
  context.font = 'bold 12px monospace';
  const width = context.measureText(text).width;
  context.fillStyle = '#203930';
  context.fillRect(x-width/2-4,y+9,width+8,17);
  context.textAlign = 'center';
  context.fillStyle = fill;
  context.fillText(text,x,y+21);
}

function redrawMap() {
  for (const [index, screen] of world.screens.entries()) {
    const position = index === 0 ? 'entrance' : 'bench';
    screen.connected = index === 0 || contract.benchCommissioned;
    screen.fault = contract.closed ? '' : contract.orders.some(item => item.screen === position && item.kind !== 'cache') ? 'Panel blank' : '';
  }
  renderer.draw(world,null,null);
  tag(entranceDisplay,'ENTRANCE DISPLAY','#b4f1cf',false);
  tag(oldBench,'ORIGINAL','#f3b197',true);
  tag(newBench,'REPLACEMENT','#f9db8e',true);
  if (contract.benchProgramme) tag(benchDisplay,'BENCH DISPLAY','#b4f1cf',false);
  const reaction = contract.last.find(item => item.outcome === 'correct' || item.outcome === 'wrong');
  if (reaction) {
    const seat = reaction.outcome === 'correct' ? newBench : oldBench;
    const [x,y] = renderer.iso(seat.x,seat.y);
    context.fillStyle = '#c89a75';
    context.fillRect(x-3,y-18,6,6);
    context.fillStyle = reaction.outcome === 'correct' ? '#f8db8e' : '#e68874';
    context.fillRect(x-4,y-12,8,7);
    context.fillRect(x+2,y-6,6,2);
  }
}

function render() {
  const remaining = SHIFT_SECONDS - contract.elapsed;
  clock.textContent = practice ? 'PRACTICE' : shiftTimeLabel(remaining);
  put('clock-label',running ? 'Shift running' : contract.closed && !practice ? 'Shift closed' : 'Shift paused');
  startButton.disabled = running || (contract.closed && !practice);
  startButton.textContent = contract.elapsed && !contract.closed ? 'Resume shift' : 'Start shift';
  pauseButton.disabled = !running;
  speedButton.setAttribute('aria-pressed',String(fast));
  speedButton.textContent = fast ? 'Normal speed' : 'Fast forward ×4';
  buyButton.disabled = contract.closed || contract.cash < SECOND_SCREEN_COST;
  put('correct','Replacement ' + contract.counts.correct + ' / ' + TARGET.correct);
  put('paid','Paid ' + contract.counts.paid + ' / ' + TARGET.paid);
  put('wrong','Original ' + contract.counts.wrong + ' / max ' + TARGET.wrong);
  put('cash','Funds ' + gbp.format(contract.cash));
  const time = practice ? practiceSeconds : Math.max(0,contract.elapsed - 1);
  for (const position of ['entrance','bench'] as const) {
    const fault = contract.closed ? undefined : contract.orders.find(item => item.screen === position);
    put(position + '-now',position === 'bench' && !contract.benchCommissioned ? 'OFF AIR · AWAITING COMMISSIONING' : fault?.kind === 'power' ? 'PLAYER OFFLINE · NO HEARTBEAT' : fault?.kind === 'input' ? 'PLAYER ONLINE · DISPLAY ON WRONG INPUT' :
      fault?.kind === 'cache' ? 'ON AIR FROM CACHE  ' + NOTICES.original :
        'ON AIR  ' + NOTICES[contract.activeNotice(position,time)]);
  }
  const order = contract.closed ? undefined : contract.orders.find(item => item.screen === inspected);
  const assetState = (position:ScreenPosition) => {
    const fault = contract.orders.find(item => item.screen === position);
    if (position === 'bench' && !contract.benchProgramme) return 'not installed';
    if (position === 'bench' && !contract.benchCommissioned) return 'awaiting commissioning';
    return fault && !contract.closed ? 'attention required' : 'on air';
  };
  put('register',ASSET_NAMES.entrance + ' — ' + assetState('entrance') + ' | ' + ASSET_NAMES.bench + ' — ' + assetState('bench'));
  element<HTMLButtonElement>('inspect-bench').disabled = !contract.benchProgramme;
  const installing = !contract.closed && inspected === 'bench' && !contract.benchCommissioned;
  element('work-order').hidden = !inspected;
  element('check-signal').hidden = !installing || contract.benchSignalChecked;
  element('commission').hidden = !installing || !contract.benchSignalChecked;
  element('refresh-player').hidden = order?.kind !== 'cache';
  const dispatch = element<HTMLButtonElement>('dispatch');
  dispatch.hidden = !order || order.kind === 'cache';
  dispatch.disabled = Boolean(contract.visit) || contract.cash < CALLOUT_COST;
  put('fault',!inspected ? '' : ASSET_NAMES[inspected] + ' · ' + (installing
    ? contract.benchSignalChecked ? 'Heartbeat present. Test card visible. Commission to put this programme on air.' : 'Installed. No acceptance check on file. Check the player and panel signal.'
    : order?.kind === 'cache' ? 'Heartbeat present. The panel is airing the notice approved when there was only one bench.'
    : order?.kind === 'power' ? 'No heartbeat. The caretaker turned off the socket marked Switch Off After The Meeting. The meeting was last Tuesday.'
    : order?.kind === 'input' ? 'Heartbeat present. Panel photograph shows the ribbon inspection input. No ribbon signal is present.'
    : 'Heartbeat present. Panel showing the scheduled programme.'));
  if (contract.visit) put('service-feedback',ASSET_NAMES[contract.visit.screen] + ' · Engineer en route. '
    + Math.max(0,contract.visit.arrival - contract.elapsed) + ' seconds to site. Resume to advance the visit.');
  else put('service-feedback',contract.lastService);
  put('next-step',contract.orders.length && !contract.closed ? 'Inspect the player marked attention required. The clock advances only while the shift runs.' :
    practice ? 'Practice is off the clock. The signed report stays as filed.' :
    contract.closed ? 'The shift is closed. Review the figures or open another shift.' :
    running ? 'Watch the player register. New faults pause the shift.' :
    !tested ? 'Test the entrance programme first. Open the player register to check its status.' :
    contract.elapsed === 0 ? 'Revise and test the slots, or start the shift when ready.' : 'Resume the shift when ready.');
  if (contract.last.length) {
    element('observations').replaceChildren(...contract.last.map(reaction => {
      const item = document.createElement('li');
      item.textContent = (reaction.screen === 'bench' ? 'Bench display · ' : 'Entrance display · ') + notices[reaction.outcome];
      return item;
    }));
  }
  redrawMap();
}

function showReport() {
  running = false;
  const {passed,checks} = contract.report();
  put('decision',passed ? 'Contract discharged. The distinction between the benches has been established.' :
    'Contract retained for further action. The original bench will remain available during any appeal.');
  element('checks').replaceChildren(...checks.map(check => {
    const row = document.createElement('li');
    const margin = check.limit ? check.target - check.value : check.value - check.target;
    const comparison = check.limit ? 'maximum ' : 'target ';
    const note = margin < 0 ? Math.abs(margin) + (check.limit ? ' over limit' : ' short') :
      margin === 0 ? 'exactly on ' + (check.limit ? 'limit' : 'target') :
        margin + (check.limit ? ' under limit' : ' above target');
    row.textContent = check.label + ' — ' + check.value + ' · ' + comparison + check.target + ' · ' + note + '.';
    return row;
  }));
  const visits = document.createElement('li');
  visits.textContent = 'Engineer call-outs — ' + contract.visits + ' · ' + gbp.format(contract.visits * CALLOUT_COST) + ' charged.';
  element('checks').append(visits);
  reportDialog.showModal();
}

element('test').addEventListener('click',() => {
  running = false;
  tested = true;
  const test = contract.trial();
  put('test-result','15-second test · ' + test.correct + ' directed correctly, ' + test.wrong + ' sent to the original, ' + test.paid + ' paid views. Shift totals unchanged.');
  render();
});
for (const position of ['entrance','bench'] as const) {
  element('inspect-' + position).addEventListener('click', () => { inspected = position; render(); });
}
plan.addEventListener('click', event => {
  const tile = renderer.tileAt(event.clientX,event.clientY);
  if (!tile) return;
  if (tile.x === entranceDisplay.x && tile.y === entranceDisplay.y) inspected = 'entrance';
  else if (contract.benchProgramme && tile.x === benchDisplay.x && tile.y === benchDisplay.y) inspected = 'bench';
  render();
});
element('check-signal').addEventListener('click', () => { contract.checkBenchSignal(); render(); });
element('commission').addEventListener('click', () => { contract.commissionBench(); render(); });
element('refresh-player').addEventListener('click', () => {
  if (inspected) contract.refresh(inspected);
  render();
});
element('dispatch').addEventListener('click', () => {
  if (inspected) contract.dispatch(inspected);
  render();
});
buyButton.addEventListener('click',() => {
  if (!contract.buyScreen()) return;
  world.screens.push(makeScreen(benchDisplay));
  world.cables.set('9,8','conduit');
  world.cables.set('10,8','conduit');
  inspected = 'bench';
  put('test-result','RP-02 installed. Check its signal and commission it in the player register.');
  programmeUI();
  render();
});
startButton.addEventListener('click',() => { running = true; render(); });
pauseButton.addEventListener('click',() => { running = false; render(); });
speedButton.addEventListener('click',() => { fast = !fast; render(); });
element('again').addEventListener('click',reset);
element('reset').addEventListener('click',reset);
element('practice').addEventListener('click',() => {
  practice = running = true;
  practiceSeconds = contract.elapsed;
  reportDialog.close();
  render();
});
if (location.protocol === 'file:') element('estate-link').hidden = true;

reset();
setInterval(() => {
  if (!running) return;
  world.moveVisitors();
  tenths += fast ? 4 : 1;
  if (tenths < 10) { redrawMap(); return; }
  tenths -= 10;
  if (practice) {
    practiceSeconds++;
    contract.last = contract.sample(practiceSeconds);
  } else {
    const previous = contract.orders.length;
    contract.tick();
    if (contract.closed) showReport();
    else if (contract.orders.length > previous) {
      running = false;
      put('service-feedback','');
      element('register').scrollIntoView({block:'nearest'});
    }
  }
  render();
},100);
