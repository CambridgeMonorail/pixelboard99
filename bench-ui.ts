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
  put('bench-caption',contract.benchProgramme ? 'Online. Waiting customers receive this programme at the benches.' :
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
    screen.fault = contract.closed ? '' : contract.orders.find(item => item.screen === position)?.kind === 'input' ? 'No signage input' : '';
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
    put(position + '-now',fault?.kind === 'input' ? 'PLAYER ONLINE · DISPLAY ON WRONG INPUT' :
      fault?.kind === 'cache' ? 'ON AIR FROM CACHE  ' + NOTICES.original :
        'ON AIR  ' + NOTICES[contract.activeNotice(position,time)]);
  }
  const order = contract.closed ? undefined : contract.orders[0];
  element('work-order').hidden = !order;
  const name = order?.screen === 'bench' ? 'Bench player' : 'Entrance player';
  put('fault',!order ? '' : order.kind === 'cache'
    ? name + ' · Online. Still airing the notice approved when there was only one bench. The approval has outlived the bench.'
    : name + ' · Online. The panel is waiting on the input reserved for the ribbon inspection. No ribbon signal is present.');
  put('next-step',order ? 'The shift pauses for a new fault. Fix it here or resume and count the affected views.' :
    practice ? 'Practice is off the clock. The signed report stays as filed.' :
    contract.closed ? 'The shift is closed. Review the figures or open another shift.' :
    running ? 'Watch the players and public observations. New work orders pause the shift.' :
    !tested ? 'First, test the current programme. See which bench people reach before you start the shift.' :
    contract.elapsed === 0 ? 'Change the slots and test again, or start the shift when the programme is ready.' :
      'Resume the shift when the displays are ready.');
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
  reportDialog.showModal();
}

element('test').addEventListener('click',() => {
  running = false;
  tested = true;
  const test = contract.trial();
  put('test-result','15-second test · ' + test.correct + ' directed correctly, ' + test.wrong + ' sent to the original, ' + test.paid + ' paid views. Shift totals unchanged.');
  render();
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-service]')) {
  button.addEventListener('click',() => {
    const kind = contract.orders[0]?.kind;
    const action = button.dataset.service as 'refresh'|'input'|'restart';
    const resolved = contract.resolve(action);
    put('test-result',!resolved ? 'The programme test represents the scheduled content. See the work order for the current fault.' : '');
    put('service-feedback',resolved ? '' :
      kind === 'cache' ? 'The input is correct. The player is running the local copy. Replace that copy.' :
        'The player is responding. Change the panel input to see its output.');
    if (resolved) {
      put('test-result',kind === 'cache'
        ? 'The current programme has replaced the authorised obsolete programme. Resume when ready.'
        : 'Signage input restored. The ribbon inspection input has been left available. Resume when ready.');
    }
    render();
  });
}
buyButton.addEventListener('click',() => {
  if (!contract.buyScreen()) return;
  world.screens.push(makeScreen(benchDisplay));
  world.cables.set('9,8','conduit');
  world.cables.set('10,8','conduit');
  put('test-result','Bench display commissioned. Run a test to review the split.');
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
    const previous = contract.orders[0];
    contract.tick();
    if (contract.closed) showReport();
    else if (!previous && contract.orders[0]) {
      running = false;
      put('service-feedback','');
      element('work-order').hidden = false;
      element('work-order').scrollIntoView({block:'nearest'});
    }
  }
  render();
},100);
