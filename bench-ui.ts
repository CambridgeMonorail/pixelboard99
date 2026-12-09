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
const bakeryExit = { x: 5.8, y: 9.3 };
const bakeryLine = { x: 7, y: 11 };
const bakerySites = {shared:{x:7,y:8},install:{x:7,y:11}};
type BakerySite = keyof typeof bakerySites;
let chosenBakerySite: BakerySite | null = null;
let bakeryProgress = 0;
let bakeryFrame = 0;

const PARCEL_WALK_SECONDS = 3;
const reducedParcelMotion = matchMedia('(prefers-reduced-motion: reduce)');
let parcelWalkers: {from: Point; path: Point; to: Point; start: number; colour: string}[] = [];

let contract = new BenchContract();
let world = new Simulation();
let running = false;
let contractStarted = false;
let practice = false;
let fast = false;
let tested = false;
let openingBooking: 'paid'|'replacement'|null = null;
const triedOpeningBooking = new Set<Notice>();
let tutorial:'choose'|'ready'|'walking'|'arrived'|'done' = 'choose';
let openingWalker:Point | null = null;
let openingDestination:Point | null = null;
let openingResult = '';
let openingFrame = 0;
let previewTimer: number | undefined;
let inspected:ScreenPosition | null = null;
const deskViews = ['playlist','jobs','players','results'] as const;
type DeskView = typeof deskViews[number];

function openDesk(view: DeskView) {
  for (const item of deskViews) {
    element('desk-' + item).setAttribute('aria-pressed',String(item === view));
    element('desk-' + item + '-view').hidden = item !== view;
  }
}
for (const view of deskViews) {
  element('desk-' + view).addEventListener('click', () => {
    openDesk(view);
    if (view === 'results') renderLiveTargets();
  });
}
let practiceSeconds = 0;
let tenths = 0;

const notices: Record<Outcome, string> = {
  correct: 'Customer seated at the Parcel Hatch bench. The Key Cutting bench remains available for key cutting.',
  wrong: 'Customer waited at the Key Cutting bench. The Authority has counted the sitting.',
  paid: 'Half a Kitchen confirms receipt of the required attention.',
  pass: 'Customer proceeded without requiring a seating determination.'
};

function put(id: string, value: string) { element(id).textContent = value; }

function makeScreen(point: Point): Screen {
  return {...point, kind:'commercial', player:'industrial', content:'balanced', fault:'', connected:true, glare:false};
}

function reset(replayProgramme?: Programme) {
  contract = new BenchContract();
  if (replayProgramme) contract.programme = replayProgramme;
  parcelWalkers = [];
  world = new Simulation();
  // The contract adds pedestrian connections for the parcel and bakery queues.
  for (const x of [7, 12, 13]) {
    for (const y of [9, 10, 11]) world.grid[y][x] = 'path';
  }
  world.grid[9][10] = 'path';
  world.grid[9][2] = 'path';
  world.screens = [makeScreen(entranceDisplay)];
  world.cables.set('8,7','conduit');
  world.cables.set('7,7','conduit');
  running = practice = fast = tested = contractStarted = false;
  tenths = practiceSeconds = 0;
  inspected = null;
  openDesk('playlist');
  cancelAnimationFrame(openingFrame);
  cancelAnimationFrame(bakeryFrame);
  bakeryProgress = 0;
  chosenBakerySite = null;
  put('site-description','Pick a location to see what it costs and what happens if the cable fails.');
  openingWalker = openingDestination = null;
  openingResult = '';
  openingBooking = null;
  triedOpeningBooking.clear();
  put('opening-booking-result','');
  tutorial = replayProgramme ? 'done' : 'choose';
  contract.last = [contract.testCustomer()];
  reportDialog.close();
  cancelPreview();
  element('preview-people').replaceChildren();
  element('preview-air').hidden = element('preview-card').hidden = true;
  put('preview-summary','Practice only. The clock, budget and score stay put.');
  put('test-result','');
  put('parcel-observation','Parcel shoppers wait by the screen for directions.');
  put('playlist-coach',replayProgramme
    ? 'Your last entrance playlist is ready to edit. Test it or start the next contract.'
    : 'Next, try the advert. The same screen has to guide customers and earn money from airtime.');
  put('bakery-result','');
  put('millennium-result','');
  put('service-feedback','');
  put('interrupt-feedback','');
  programmeUI();
  render();
}

const signContent: Record<Notice, {headline: string; copy: string; effect: string}> = {
  replacement: {headline: 'ORDER COLLECTION →', copy: 'Please wait at the Parcel Hatch bench.', effect: 'Sends parcel customers to the Parcel Hatch bench (C), where staff bring orders.'},
  original: {headline: 'ORDER COLLECTION →', copy: 'Please wait at the Key Cutting bench.', effect: 'Sends parcel customers to the Key Cutting bench (B). Staff bring parcels to the Parcel Hatch bench (C).'},
  paid: {headline: '50% OF A KITCHEN', copy: '100% finance available. The other half is extra.', effect: 'Earns money when shoppers watch. Parcel customers get no directions.'},
  safety: {headline: 'KEEP ROUTE CLEAR', copy: 'The fire exit is to remain unoccupied, including temporarily.', effect: 'Shows a safety notice. It earns no advertising money and gives no parcel directions.'}
};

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
      const row = document.createElement('div');
      const label = document.createElement('label');
      label.textContent = 'Slot ' + (slot + 1);
      const select = document.createElement('select');
      select.setAttribute('aria-label', (position === 'entrance' ? 'Entrance' : 'Bench') + ' slot ' + (slot + 1));
      for (const [key,name] of Object.entries(NOTICES)) select.add(new Option(name,key,false,key === value));
      const sign = document.createElement('div');
      sign.className = 'slot-sign';
      const headline = document.createElement('strong');
      const copy = document.createElement('span');
      sign.append(headline, copy);
      const effect = document.createElement('p');
      effect.className = 'slot-effect';
      effect.id = position + '-slot-' + (slot + 1) + '-effect';
      select.setAttribute('aria-describedby', effect.id);
      function updateSign(notice: Notice) {
        const message = signContent[notice];
        sign.dataset.notice = notice;
        headline.textContent = message.headline;
        copy.textContent = message.copy;
        effect.textContent = notice === 'paid' && position === 'bench'
          ? 'Earns money from views. Parcel customers at the benches follow the sign to the Key Cutting bench instead.'
          : message.effect;
      }
      updateSign(value);
      select.addEventListener('change', () => {
        programme[slot] = select.value as Notice;
        updateSign(programme[slot]);
        put('test-result','Programme revised. Run another test to see the effect.');
        render();
      });
      label.append(select);
      row.append(label, sign, effect);
      container.append(row);
    }
  }
  element('bench-now').hidden = !contract.benchProgramme;
  buyButton.hidden = Boolean(contract.benchProgramme);
  put('bench-caption',contract.benchProgramme ? 'Edit the local programme before or after commissioning.' :
    '£450 to put directions at the benches and sell more time at the entrance.');
}

function tag(point: Point, text: string, fill: string, drawSeat: boolean, compact = false) {
  const [x,y] = renderer.iso(point.x,point.y);
  if (drawSeat) {
    context.fillStyle = '#57483d';
    context.fillRect(x-12,y-5,24,5);
    context.fillRect(x-9,y,3,5);
    context.fillRect(x+7,y,3,5);
    context.fillStyle = fill;
    context.fillRect(x-12,y-7,24,3);
  }
  context.font = compact ? 'bold 19px monospace' : 'bold 25px monospace';
  const width = context.measureText(text).width;
  context.fillStyle = '#203930';
  context.fillRect(x-width/2-6,y+10,width+12,30);
  context.textAlign = 'center';
  context.fillStyle = fill;
  context.fillText(text,x,y+33);
}

function mapNote(x: number,y: number,text: string,colour: string) {
  context.font = 'bold 18px monospace';
  context.textAlign = 'right';
  const width = context.measureText(text).width;
  context.fillStyle = '#203930';
  context.fillRect(x-width-7,y-19,width+14,25);
  context.fillStyle = colour;
  context.fillText(text,x,y);
}

function parkSurface(x:number,y:number,width:number,depth:number,colour:string,lift = 0) {
  context.beginPath();
  for (const [index,[gx,gy]] of [[x,y],[x+width,y],[x+width,y+depth],[x,y+depth]].entries()) {
    const [px,py] = renderer.iso(gx,gy);
    if (index) context.lineTo(px,py-lift);
    else context.moveTo(px,py-lift);
  }
  context.closePath();
  context.fillStyle = colour;
  context.fill();
}

function parkSign(point:Point,text:string) {
  const [x,y] = renderer.iso(point.x,point.y);
  context.font = 'bold 13px monospace';
  const width = context.measureText(text).width;
  context.fillStyle = '#21372e';
  context.fillRect(x-width/2-3,y-20,width+6,17);
  context.fillStyle = '#fff0bd';
  context.textAlign = 'center';
  context.fillText(text,x,y-7);
}

function drawParkLandmarks() {
  parkSurface(.6,10.45,3.05,4.0,'#545951');
  parkSurface(1.55,9.5,.9,1.05,'#545951');
  for (let space=0; space<4; space++) {
    parkSurface(.8,10.8+space*.92,2.3,.045,'#b2ab92');
  }
  for (const [space,colour] of [[0,'#a4584d'],[2,'#708da2']] as const) {
    const y = 10.95+space*.92;
    parkSurface(1.05,y,1.45,.56,'#313c38');
    parkSurface(1.05,y,1.45,.56,colour,6);
    parkSurface(1.35,y+.05,.7,.46,'#b9c5bc',9);
  }
  parkSign({x:1.6,y:13.0},'CAR PARK');
  // Pay-and-display machine at the pedestrian entrance to the car park.
  const [meterX,meterY] = renderer.iso(2.55,10.15);
  context.fillStyle = '#263c39';
  context.fillRect(meterX-5,meterY-25,12,25);
  context.fillStyle = '#abc6b2';
  context.fillRect(meterX-3,meterY-22,8,5);
  context.fillStyle = '#e5be74';
  context.fillRect(meterX-1,meterY-12,5,2);
  parkSign({x:2.8,y:10.6},'EXACT CHANGE ONLY');

  parkSurface(11.9,11.15,1.55,.65,'#815944');
  parkSurface(11.9,11.15,1.55,.65,'#b3835c',14);
  parkSurface(12.15,11.2,1.05,.3,'#e4be86',5);
  parkSign({x:12.7,y:11.55},'PARCEL HATCH');
  if (tested || contract.cableDowntime) parkSign({x:4.7,y:8.9},'KEEP EXIT CLEAR');
}

function drawBakeryCable(cableOut: boolean, bakerySite: BakerySite|null) {
  const junction = {x:8,y:7};
  const branch = {x:7,y:7};
  const bite = {x:8,y:7.55};
  const colour = cableOut ? '#ff9979' : '#9beac8';
  const routes = [[junction,branch,entranceDisplay]];
  if (bakerySite === 'shared') routes.push([branch,bakerySites.shared]);
  if (contract.benchProgramme) routes.push([junction,{x:11,y:7},benchDisplay]);
  if (cableOut) {
    routes.push([world.cabinet,{x:8,y:7.72}], [{x:8,y:7.38},junction]);
  } else routes.push([world.cabinet,junction]);
  context.save();
  context.lineJoin = context.lineCap = 'round';
  for (const route of routes) {
    context.beginPath();
    route.forEach((point,index) => {
      const [x,y] = renderer.iso(point.x,point.y);
      if (index) context.lineTo(x,y);
      else context.moveTo(x,y);
    });
    context.strokeStyle = '#172d29';
    context.lineWidth = 9;
    context.stroke();
    context.strokeStyle = colour;
    context.lineWidth = 4;
    if (cableOut) context.setLineDash([6,4]);
    context.stroke();
    context.setLineDash([]);
  }
  if (cableOut) {
    const [x,y] = renderer.iso(bite.x,bite.y);
    context.fillStyle = '#452920';
    context.fillRect(x-9,y-9,18,18);
    context.strokeStyle = colour;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x-5,y-5);
    context.lineTo(x+5,y+5);
    context.moveTo(x+5,y-5);
    context.lineTo(x-5,y+5);
    context.stroke();
    mapNote(x+162,y-53,'KEITH’S BITE',colour);
  }
  context.restore();
}

function redrawMap() {
  for (const [index, screen] of world.screens.entries()) {
    const position = index === 0 ? 'entrance' : 'bench';
    screen.connected = index === 0 || contract.benchCommissioned;
    screen.fault = contract.closed ? '' : Boolean(contract.faultFor(position)) ? 'Panel blank' : '';
  }
  renderer.draw(world,null,null);
  drawParkLandmarks();
  const cableOut = !contract.closed && contract.orders.some(order => order.kind === 'rodent');
  const fitted = contract.bakeryResolution;
  const siteOnMap = fitted === 'shared' || fitted === 'install' ? fitted : !fitted ? chosenBakerySite : null;
  if (cableOut || siteOnMap) drawBakeryCable(cableOut,siteOnMap);
  const highlightedDestination = tutorial === 'walking' ? openingDestination
    : tutorial === 'arrived' && openingBooking === 'replacement' ? newBench : null;
  if (highlightedDestination) {
    context.beginPath();
    context.moveTo(...renderer.iso(entranceDisplay.x,entranceDisplay.y));
    context.lineTo(...renderer.iso(highlightedDestination.x,entranceDisplay.y));
    context.lineTo(...renderer.iso(highlightedDestination.x,highlightedDestination.y));
    context.strokeStyle = '#fff0ad';
    context.lineWidth = 3;
    context.setLineDash([7,5]);
    context.stroke();
    context.setLineDash([]);
  }
  const openingAdvert = tutorial === 'arrived' && openingBooking === 'paid';
  const waiting = openingAdvert ? 1 : contract.collectionQueue.length;
  const queueScreen = contract.benchCommissioned ? benchDisplay : entranceDisplay;
  for (let index = 0; index < waiting; index++) {
    const from = parcelQueuePosition(queueScreen,index);
    drawCustomer(from.x,from.y,'#ecac72');
  }
  for (const walker of parcelWalkers) {
    if (reducedParcelMotion.matches) {
      drawCustomer(walker.to.x,walker.to.y,walker.colour);
      continue;
    }
    const progress = Math.min(1, (contract.elapsed + tenths / 10 - walker.start) / PARCEL_WALK_SECONDS);
    const onPath = progress >= .25;
    const from = onPath ? walker.path : walker.from;
    const to = onPath ? walker.to : walker.path;
    const fraction = onPath ? (progress - .25) / .75 : progress / .25;
    const x = Math.round(from.x + (to.x - from.x) * fraction);
    const y = Math.round(from.y + (to.y - from.y) * fraction);
    drawCustomer(x,y,walker.colour,Math.floor(progress * 18) % 2 ? 2 : -2);
  }
  const onAir = tutorial === 'arrived' ? openingBooking ?? 'replacement'
    : tutorial === 'done' ? contract.activeNotice('entrance',practice ? practiceSeconds : contract.elapsed,!practice && !contract.closed)
      : contract.programme[0];
  const screenMessage = cableOut ? 'NO FEED' : contract.faultFor('entrance') && !contract.closed ? 'OFF' :
    onAir === 'paid' ? 'ADVERT' : onAir === 'safety' ? 'NOTICE' : onAir === 'replacement' ? 'TO C' : 'TO B';
  tag(entranceDisplay,'A · ' + screenMessage,cableOut ? '#ff9979' : onAir === 'paid' ? '#ffdd9c' : '#b4f1cf',false,true);
  if (waiting) {
    const [x,y] = renderer.iso(queueScreen.x,queueScreen.y);
    mapNote(x-39,y-38,waiting + ' waiting for directions', '#ffdd9c');
  }
  if (openingAdvert) {
    const [x,y] = renderer.iso(entranceDisplay.x,entranceDisplay.y);
    drawCustomer(x+27,y+2,'#f4d788');
  }
  if (tutorial === 'arrived' && openingBooking === 'replacement') {
    const [x,y] = renderer.iso(newBench.x,newBench.y);
    drawCustomer(x+12,y,'#9ee3ad');
  }
  if (contract.faultFor('entrance')?.kind === 'windows' && !contract.closed) {
    const [x,y] = renderer.iso(entranceDisplay.x,entranceDisplay.y);
    context.fillStyle = '#224cc7';
    context.fillRect(x-9,y-18,18,10);
    context.fillStyle = '#eee';
    context.fillRect(x-6,y-15,10,1);
    context.fillRect(x-6,y-12,6,1);
  }
  tag(oldBench,'B','#f3b197',true);
  tag(newBench,'C','#f9db8e',true);
  if (contract.benchProgramme) tag(benchDisplay,cableOut ? 'RP-02 · NO FEED' : 'RP-02',
    cableOut ? '#ff9979' : '#b4f1cf',false,true);
  if (tested || contract.cableDowntime) {
    tag(bakeryExit,'D','#f8d184',false);
    const [lineX,lineY] = renderer.iso(bakeryLine.x,bakeryLine.y);
    context.fillStyle = '#fff2b0';
    context.fillRect(lineX-27,lineY+6,54,3);
    if (fitted === 'install' || fitted === 'shared') {
      const [screenX,screenY] = renderer.iso(bakerySites[fitted].x,bakerySites[fitted].y);
      context.fillStyle = '#233b30';
      context.fillRect(screenX+8,screenY-28,29,20);
      context.fillStyle = cableOut && fitted === 'shared' ? '#be7c67' : '#b4f1cf';
      context.fillRect(screenX+11,screenY-25,23,12);
    }
    if (siteOnMap) {
      const [siteX,siteY] = renderer.iso(bakerySites[siteOnMap].x,bakerySites[siteOnMap].y);
      const siteLabel = siteOnMap === 'shared' ? cableOut ? 'E · NO FEED' : 'E · SHARED FEED'
        : cableOut && fitted === 'install' ? 'F · STILL ON' : 'F · SAVED DIRECTIONS';
      mapNote(siteX+(siteOnMap === 'shared' ? 116 : 5),siteY+62,siteLabel,cableOut && siteOnMap === 'shared' ? '#ff9979' : '#b4f1cf');
    }
    const hasDirections = contract.temporaryArrow || contract.bakeryResolution === 'install';
    if (cableOut && contract.temporaryArrow) {
      context.fillStyle = '#fff2b0';
      context.font = 'bold 22px monospace';
      context.fillText('→',lineX-20,lineY-8);
    }
    for (let i=0; i<3; i++) {
      const queueProgress = cableOut ? hasDirections ? Math.min(1,(contract.cableDowntime % 3 + tenths/10)/3) : 0 : bakeryProgress;
      const fraction = Math.min(1,Math.max(0,queueProgress*1.4-i*.2));
      const [x,y] = renderer.iso(bakeryExit.x+(bakeryLine.x-bakeryExit.x)*fraction+i*.29,
        bakeryExit.y+(bakeryLine.y-bakeryExit.y)*fraction-i*.21*(1-fraction));
      drawCustomer(x,y,'#f9ce82');
    }
  }
  if (openingWalker) {
    const [x,y] = renderer.iso(openingWalker.x,openingWalker.y);
    drawCustomer(x,y,'#f6d67a');
  }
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

function parcelQueuePosition(screen: Point,index: number): Point {
  const [x,y] = renderer.iso(screen.x,screen.y);
  return {x:x-17-index*10,y:y+8+index*6};
}

function updateParcelWalkers() {
  const screen = contract.benchCommissioned ? benchDisplay : entranceDisplay;
  parcelWalkers = parcelWalkers.filter(walker => contract.elapsed - walker.start < PARCEL_WALK_SECONDS);
  const [pathX,pathY] = renderer.iso(screen.x,8);
  for (const departure of contract.parcelDepartures) {
    const directed = departure.destination === 'collection';
    const destination = directed ? newBench : contract.benchCommissioned ? {x:15,y:8} : {x:1,y:8};
    const [x,y] = renderer.iso(destination.x,destination.y);
    parcelWalkers.push({
      from: parcelQueuePosition(screen,departure.index),
      path: {x:pathX,y:pathY},
      to: {x,y},
      start: contract.elapsed,
      colour: directed ? '#9ee3ad' : '#e69b9a'
    });
  }
  const directed = contract.parcelDepartures.filter(person => person.destination === 'collection').length;
  const left = contract.parcelDepartures.length - directed;
  if (left || directed) {
    put('parcel-observation', [
      directed ? directed + ' followed the directions to the Parcel Hatch bench.' : '',
      left ? left + ' gave up waiting and left. No parcel was involved in the departure.' : ''
    ].filter(Boolean).join(' '));
  }
}

function drawCustomer(x: number,y: number,coat: string,stride = 0) {
  context.fillStyle = '#233b30';
  context.fillRect(x-7,y-24,14,27);
  context.fillStyle = '#e3ad82';
  context.fillRect(x-4,y-22,8,8);
  context.fillStyle = coat;
  context.fillRect(x-5,y-14,10,10);
  context.fillRect(x-4,y-3-stride,3,5);
  context.fillRect(x+1,y-3+stride,3,5);
}

function updateBenchMapFeedback(cableOut:boolean, cableMessage:string) {
  const fault = contract.orders.at(-1);
  let changed: string;
  let next: string;
  if (tutorial === 'choose') {
    changed = 'Screen A still sends shoppers to the Key Cutting bench (B).';
    next = 'Select screen A or choose Edit entrance sign with guidance.';
  } else if (tutorial === 'ready' || tutorial === 'walking') {
    changed = tutorial === 'walking' ? 'Jean is following the message on screen A.' :
      openingResult || 'You’re editing the first message on screen A.';
    next = tutorial === 'walking' ? 'Watch where Jean goes.' :
      'Choose a message in Entrance slot 1, then select Test with a shopper.';
  } else if (tutorial === 'arrived') {
    changed = openingBooking === 'paid' ? 'The advert is on screen. A parcel customer is waiting for directions.' :
      openingBooking === 'replacement' ? 'Parcel directions are on screen. The shopper heads to the Parcel Hatch bench.' :
      'Jean reached the Parcel Hatch bench (C).';
    next = triedOpeningBooking.size === 2 ? 'Choose Open the playlist to set up the full loop.' :
      openingBooking === 'paid' ? 'Choose Keep parcel directions up to compare.' : 'Choose Run the booked advert to compare.';
  } else if (contract.closed && !practice) {
    changed = 'The shift has ended. Your figures are on the certificate.';
    next = 'Read the certificate, then replay or choose another contract.';
  } else if (contract.visit) {
    changed = 'Engineer dispatched to ' + ASSET_NAMES[contract.visit.order.screen] + '.';
    next = running ? 'Watch the affected screen for the picture to return.' : 'Choose Resume countdown to give the engineer time to arrive.';
  } else if (fault && !contract.closed) {
    changed = cableOut ? cableMessage : ASSET_NAMES[fault.screen] + ' needs attention. The countdown has paused.';
    next = 'Open Players and inspect the affected screen for repair options.';
  } else if (contract.bookingPending) {
    changed = 'Half a Kitchen’s booked slot is due. The countdown has paused.';
    next = 'Run the booked advert or refund it to show parcel directions.';
  } else if (contract.millennium === 'pending') {
    changed = 'A Millennium assurance fax has arrived. The countdown has paused.';
    next = 'Open the job inbox and choose how to handle the assurance.';
  } else if (practice) {
    changed = 'The programme is running in practice, off the contract clock.';
    next = 'Watch what shoppers do, then adjust the playlist if needed.';
  } else if (!contractStarted) {
    changed = tested ? 'The entrance playlist has been tested.' : 'The entrance playlist is ready to edit.';
    next = tested ? 'Start the 5-minute contract or review the optional bakery job.' :
      'Edit the playlist and test all three slots, or start the 5-minute contract.';
  } else {
    changed = contract.lastService || (running ? 'The shift is running. Shoppers are reading the signs.' : 'The shift is paused.');
    next = running ? 'Watch the parcel queue and paid views. Pause to change a sign.' :
      'Choose Resume countdown when you’re ready.';
  }
  const status = element('bench-change');
  if (status.textContent !== changed) status.textContent = changed;
  const guidance = element('bench-next');
  if (guidance.textContent !== next) guidance.textContent = next;
}

function render() {
  const remaining = SHIFT_SECONDS - contract.elapsed;
  clock.textContent = practice ? 'PRACTICE' : shiftTimeLabel(remaining);
  put('clock-label',running ? 'Countdown running' : contract.closed && !practice ? 'Contract ended' :
    contractStarted ? 'Countdown paused' : 'Practice · countdown off');
  startButton.disabled = tutorial !== 'done' || running || contract.millennium === 'pending' || contract.bookingPending || (contract.closed && !practice);
  const playLabel = practice ? 'Resume practice' : contractStarted && !contract.closed ? 'Resume countdown' : 'Start 5-minute contract';
  startButton.title = playLabel;
  startButton.textContent = '▶ ' + playLabel;
  const playlistStart = element<HTMLButtonElement>('start-from-playlist');
  playlistStart.hidden = contractStarted || contract.closed;
  playlistStart.disabled = startButton.disabled;
  startButton.setAttribute('aria-label',playLabel);
  pauseButton.disabled = !running;
  element('contract-brief').hidden = tutorial !== 'done' || contractStarted || contract.closed;
  speedButton.setAttribute('aria-pressed',String(fast));
  speedButton.title = fast ? 'Return to normal speed' : 'Fast forward ×4';
  put('speed-label',fast ? '4×' : '1×');
  buyButton.disabled = contract.closed || contract.cash < SECOND_SCREEN_COST;
  put('correct','Parcel Hatch bench ' + contract.counts.correct + ' / ' + TARGET.correct);
  put('paid','Paid views ' + contract.counts.paid + ' / ' + TARGET.paid);
  put('wrong','Key Cutting bench ' + contract.counts.wrong + ' / max ' + TARGET.wrong);
  put('cash','Funds ' + gbp.format(contract.cash));
  const queued = contract.collectionQueue.length;
  put('live-queue',queued + ' waiting · ' + contract.queueLeft + ' left without directions (max ' + PARCEL_QUEUE_LIMIT + ')');
  renderAirtime(queued);
  element('parcel-map-key').hidden = tutorial !== 'done';
  const cableStatus = element('cable-map-status');
  const cableOutNow = !contract.closed && contract.orders.some(order => order.kind === 'rodent');
  const bakery = contract.bakeryResolution ?? chosenBakerySite;
  const sharedScreens = 'Screen A' + (contract.benchProgramme ? ', bench screen RP-02' : '') +
    (bakery === 'shared' ? ' and bakery screen E' : '');
  cableStatus.hidden = tutorial !== 'done' || (!cableOutNow && bakery !== 'shared' && bakery !== 'install');
  const cableMessage = cableOutNow
    ? 'Keith bit the shared cable. No feed: ' + sharedScreens + '.' +
      (bakery === 'install' ? ' Screen F is still showing its saved directions.' : '')
    : 'Shared cable: ' + sharedScreens + '.' +
      (bakery === 'install' ? ' F can show saved directions during an outage.' : '');
  updateBenchMapFeedback(cableOutNow,cableMessage);
  if (cableStatus.textContent !== cableMessage) cableStatus.textContent = cableMessage;
  element('live-queue').dataset.busy = String(queued >= 3);
  element('entrance-controls').hidden = inspected !== 'entrance' || contract.closed;
  element<HTMLButtonElement>('interrupt-ad').disabled = !contract.elapsed || contract.closed ||
    contract.bookingAt() !== undefined || Boolean(contract.faultFor('entrance')) || contract.activeNotice('entrance',contract.elapsed,true) !== 'paid';
  put('live-queue-detail',queued + ' waiting · ' + contract.queueLeft + ' left without directions. Maximum ' + PARCEL_QUEUE_LIMIT + ' to pass. ' +
    (contract.benchCommissioned ? 'The bench display now serves this queue.' : 'The queue clears when directions go on screen. Cutting an advert costs its remaining views.'));
  put('dwell','Attention ' + contract.attentionSeconds + ' s');
  element('bakery-ticket').hidden = !tested;
  element('open-bakery-job').hidden = !tested || Boolean(contract.bakeryResolution) || contract.closed;
  element('bakery-key').hidden = !tested && !contract.cableDowntime;
  const bakeryActions = !!contract.bakeryResolution || contract.closed;
  element<HTMLButtonElement>('bakery-interrupt').disabled = bakeryActions || contract.cash < 20;
  element('bakery-sites').hidden = bakeryActions;
  element<HTMLButtonElement>('bakery-install').disabled = bakeryActions ||
    !chosenBakerySite || contract.cash < BAKERY_COST[chosenBakerySite];
  put('bakery-install',chosenBakerySite ? 'Install at ' + (chosenBakerySite === 'shared' ? 'E' : 'F') +
    ' · ' + gbp.format(BAKERY_COST[chosenBakerySite]) : 'Install selected display');
  for (const site of ['shared','install'] as const) {
    const pin = element('site-' + site);
    const [x,y] = renderer.iso(bakerySites[site].x,bakerySites[site].y);
    const pinOffset = site === 'shared' ? 70 : -27;
    pin.style.left = ((x+pinOffset)/plan.width*100) + '%';
    pin.style.top = ((y-24)/plan.height*100) + '%';
    pin.hidden = !tested || bakeryActions;
    pin.setAttribute('aria-pressed',String(chosenBakerySite === site));
    element<HTMLInputElement>('choose-' + site).checked = chosenBakerySite === site;
  }
  element('millennium-memo').hidden = !contract.millennium;
  element('desk-inbox-empty').hidden = tested || Boolean(contract.millennium);
  put('desk-jobs',contract.millennium === 'pending' ? 'Job inbox · fax' :
    tested && !contract.bakeryResolution ? 'Job inbox · bakery' : 'Job inbox');
  put('desk-players',contract.orders.length && !contract.closed ? 'Players · fault' : 'Players');
  element<HTMLButtonElement>('millennium-test').disabled = contract.millennium !== 'pending' || contract.cash < 40;
  element<HTMLButtonElement>('millennium-declare').disabled = contract.millennium !== 'pending';
  const inducted = tutorial === 'done';
  element('opening').hidden = inducted;
  for (const id of ['operations','shift-controls','shift-metrics']) element(id).hidden = !inducted;
  element('game-columns').classList.toggle('induction', !inducted);
  element('ticket-new').hidden = tutorial !== 'choose';
  element('opening-start-note').hidden = tutorial !== 'choose';
  element('opening-booking').hidden = tutorial !== 'arrived';
  element('tutorial-action').hidden = tutorial !== 'ready' &&
    (tutorial !== 'arrived' || triedOpeningBooking.size !== 2);
  for (const [id,option] of [['opening-ad','paid'],['opening-directions','replacement']] as const) {
    element(id).setAttribute('aria-pressed',String(option === openingBooking));
  }
  element('tutorial-skip').hidden = tutorial === 'walking';
  const editing = tutorial === 'ready' || tutorial === 'walking';
  const openingSlots = element('opening-slots');
  openingSlots.hidden = !editing;
  const slotHost = editing ? openingSlots : element('playlist-slots');
  const slots = element('entrance');
  if (slots.parentElement !== slotHost) slotHost.append(slots);
  const openingChoice = slots.querySelector('select');
  if (openingChoice) openingChoice.disabled = tutorial === 'walking';
  const openingSign = signContent[tutorial === 'arrived' ? openingBooking ?? 'replacement' : contract.programme[0]];
  put('ticket-sign', 'Entrance screen A · ' + openingSign.headline + ' ' + openingSign.copy);
  put('tutorial-step', tutorial === 'choose' ? 'Edit entrance screen A' :
    editing ? 'Edit the first message on the screen' : 'Who gets the next five seconds?');
  put('tutorial-instruction',tutorial === 'choose'
    ? 'Jean is collecting a parcel. Staff bring parcels to the Parcel Hatch bench (C), but the entrance screen still sends shoppers to the Key Cutting bench (B). Select screen A on the map or edit the sign with guidance.'
    : tutorial === 'ready' ? 'Choose what screen A shows first. Test it to see what a parcel customer does when that message is on screen.'
    : tutorial === 'walking' ? 'Jean is checking the message on screen A.'
    : 'Half a Kitchen has booked the next five seconds on screen A. Run the advert to earn a view, or keep the parcel directions up. Try both while the clock is paused.');
  element('opening-result').hidden = !openingResult;
  put('opening-result',openingResult);
  put('tutorial-action',tutorial === 'arrived' ? 'Open the playlist' : 'Test with a shopper');
  const time = practice ? practiceSeconds : Math.max(0,contract.elapsed - 1);
  for (const position of ['entrance','bench'] as const) {
    const fault = contract.closed ? undefined : contract.faultFor(position);
    put(position + '-now',position === 'bench' && !contract.benchCommissioned ? 'OFF AIR · AWAITING COMMISSIONING' : fault?.kind === 'windows' ? 'WORKTOP ’99 · BLUE SCREEN' : fault?.kind === 'rodent' ? 'NETWORK LINK LOST · STANDBY NOTICE' :
      fault?.kind === 'spill' ? 'PLAYER ONLINE · PANEL OBSCURED' :
        'ON AIR  ' + NOTICES[contract.activeNotice(position,practice ? time : contract.elapsed,!practice && !contract.closed)]);
  }
  const order = contract.closed ? undefined : inspected ? contract.faultFor(inspected) : undefined;
  const assetState = (position:ScreenPosition) => {
    const fault = contract.faultFor(position);
    if (position === 'bench' && !contract.benchProgramme) return 'not installed';
    if (position === 'bench' && !contract.benchCommissioned) return 'awaiting commissioning';
    return fault && !contract.closed ? 'attention required' : 'on air';
  };
  put('register',ASSET_NAMES.entrance + ' — ' + assetState('entrance') + ' | ' + ASSET_NAMES.bench + ' — ' + assetState('bench'));
  element<HTMLButtonElement>('inspect-bench').disabled = !contract.benchProgramme;
  const installing = !contract.closed && inspected === 'bench' && !contract.benchCommissioned;
  const cableOut = contract.orders.some(ticket => ticket.kind === 'rodent');
  element('temporary-arrow').hidden = order?.kind !== 'rodent' || contract.bakeryResolution === 'install';
  element<HTMLButtonElement>('temporary-arrow').disabled = contract.arrowReadyAt !== null || contract.closed;
  const arrowWait = contract.arrowReadyAt === null ? 0 : Math.max(0,contract.arrowReadyAt-contract.elapsed);
  element('queue-feedback').hidden = !cableOut;
  put('queue-feedback',(contract.bakeryResolution === 'install' ? 'Bakery display is running saved directions.' :
    contract.temporaryArrow ? 'Temporary arrow is directing the bakery queue.' :
    arrowWait ? 'Arrow is being put out · ' + arrowWait + ' s. Resume the shift to finish setup.' :
    contract.bakeryResolution === 'shared' ? 'Site E has lost its feed. The bakery requests a sign advising customers that the sign is unavailable. Put out a temporary arrow to move the queue.' :
    'Bakery customers are gathering by the fire exit.') +
    ' Cable outage so far: ' + contract.bakeryDirected + ' directed, ' + contract.bakeryMissed + ' missed.');
  element('work-order').hidden = !inspected;
  element('check-signal').hidden = !installing || contract.benchSignalChecked;
  element('commission').hidden = !installing || !contract.benchSignalChecked;
  for (const id of ['reboot','defer','patch','protect','clean','calm']) {
    const button = element<HTMLButtonElement>(id);
    button.hidden = order?.kind !== (id === 'reboot' || id === 'defer' ? 'windows' :
      id === 'patch' || id === 'protect' ? 'rodent' : 'spill');
    button.disabled = id === 'calm' ? contract.calmAdvert :
      ['patch','protect','clean'].includes(id) &&
        (Boolean(contract.visit) || contract.cash < CALLOUT_COST + (id === 'protect' ? CONDUIT_SURCHARGE : 0));
  }
  put('fault',!inspected ? '' : ASSET_NAMES[inspected] + ' · ' + (installing
    ? contract.benchSignalChecked ? 'Signal checked. The test card is visible. Put the bench screen on air when you’re ready.' : 'Installed. Check that the box behind the screen can send it a picture.'
    : order?.kind === 'windows' ? 'Dave, Field Engineering · Heartbeat intermittent. Panel photograph is blue. Worktop ’99 has performed an illegal operation. The operation has been referred to Estates.'
    : order?.kind === 'rodent' ? 'Dave, Field Engineering · Heartbeat absent. Only the cached standby notice is on air. The animal exceeds the cable specification.'
    : order?.kind === 'spill' ? 'Clive, Commercial · A customer has returned the promotional film to the screen. Please retain the original viewing figure.'
    : 'Screen working. It is showing the current playlist.'));
  const repairOptions = order?.kind === 'windows'
    ? 'Both options restore the screen. Deferring updates also prevents the scheduled restart later this shift.'
    : order?.kind === 'rodent'
      ? 'Either repair takes 12 seconds once you resume. Armouring the cable costs £45 more and protects against another bite.'
      : order?.kind === 'spill'
        ? 'Cleaning restores the screen after 12 seconds of shift time. The calmer advert reduces repeat incidents and earns £1 per view instead of £2. You can do both.'
        : '';
  element('repair-options').hidden = !repairOptions;
  put('repair-options', repairOptions);
  if (contract.visit) put('service-feedback',ASSET_NAMES[contract.visit.order.screen] + ' · Visit en route. '
    + Math.max(0,contract.visit.arrival - contract.elapsed) + ' seconds to site. Resume to advance the visit.');
  else put('service-feedback',contract.lastService);
  if (!element('desk-results-view').hidden) renderLiveTargets();
  if (contract.last.length) {
    element('observations').replaceChildren(...contract.last.map(reaction => {
      const item = document.createElement('li');
      item.textContent = (reaction.screen === 'bench' ? 'Bench display · ' : 'Entrance display · ') + notices[reaction.outcome];
      return item;
    }));
  }
  redrawMap();
}

function renderAirtime(queued: number) {
  const booking = contract.bookingAt();
  const next = BOOKED_AIRTIME.find(start => start > contract.elapsed);
  const pending = contract.bookingPending;
  element('airtime').hidden = tutorial !== 'done' || contract.closed;
  element('airtime-actions').hidden = !pending;
  const fault = contract.faultFor('entrance');
  element<HTMLButtonElement>('refund-booking').disabled = Boolean(fault) || contract.cash < BOOKING_REFUND;
  if (pending) {
    put('airtime-status',queued + ' waiting for parcel directions. The advert takes over screen A for five seconds. ' +
      (contract.benchCommissioned ? 'The bench screen can keep showing its own playlist.' : 'Show directions instead to serve the entrance queue.') +
      (fault ? ' Screen A is down. The booking can be left in place.' : ''));
  } else if (booking !== undefined) {
    put('airtime-status',(contract.bookingChoices.get(booking) === 'directions' ? '£12 refunded. Parcel directions override the booking.' :
      'Booked advert on screen A while the screen is working.') + ' The normal playlist resumes in ' + (booking + SLOT_SECONDS - contract.elapsed) + ' s.');
  } else {
    put('airtime-status',next === undefined ? 'All booking windows have ended.' :
      'Next takeover at ' + shiftTimeLabel(SHIFT_SECONDS - next) + ' remaining. The shift pauses for your decision.');
  }
}

for (const [id, choice] of [['keep-booking','advert'], ['refund-booking','directions']] as const) {
  element(id).addEventListener('click', () => {
    if (!contract.chooseBooking(choice)) return;
    render();
    startButton.focus();
  });
}

function renderLiveTargets() {
  const list = element('live-targets');
  const {checks} = contract.report();
  const rows = checks.map(({label,value,target,limit,met}) => {
    const row = document.createElement('li');
    row.dataset.state = met ? 'met' : limit ? 'failed' : 'pending';
    const progress = limit
      ? (met ? target - value + ' to spare' : value - target + ' over limit')
      : (met ? 'target reached' : target - value + ' still needed');
    row.textContent = label + ' · ' + value + ' / ' + (limit ? 'max ' : '') + target + ' · ' + progress;
    return row;
  });
  list.replaceChildren(...rows);
}

function reportAdvice(passed: boolean): string {
  if (passed) {
    if (contract.queueLeft > DISTINCTION.queueLimit) return 'For Queue Stewardship, get the number who leave without directions down to ' +
      DISTINCTION.queueLimit + '. Watch the queue and put directions back on before shoppers give up.';
    if (contract.cash < DISTINCTION.cashTarget) return 'For Budget Restraint, finish with ' + gbp.format(DISTINCTION.cashTarget) +
      ' left. Try sharing the entrance screen instead of buying a second one, or keep more booked adverts on air.';
    return 'Both distinctions awarded. Your next contract has two trains, two platforms and one advertiser with a very firm booking.';
  }
  if (contract.counts.wrong > TARGET.wrong) return 'Too many shoppers went to the Key Cutting bench. Check the playlist for any message that sends people there instead of the Parcel Hatch bench.';
  if (contract.queueLeft > PARCEL_QUEUE_LIMIT) return contract.queueLeft + ' shoppers left without directions. The limit is ' +
    PARCEL_QUEUE_LIMIT + '. Try interrupting an advert when the queue builds, or install a bench screen to show directions while the entrance runs adverts.';
  if (contract.counts.correct < TARGET.correct) return 'Too few shoppers reached the Parcel Hatch bench. Give those directions more time in the playlist and check that the screen is working.';
  if (contract.counts.paid < TARGET.paid) return 'Too few paid views. Add the Half a Kitchen advert to an entrance slot or let more of its booked adverts run.';
  return 'Too many bakery customers missed the waiting line during an outage. Try the display at site F or put out a temporary arrow when the cable fails.';
}

function showReport() {
  running = false;
  const {passed,checks,distinctions} = contract.report();
  const earned:DistinctionId[] = [];
  if (distinctions.service) earned.push('service');
  if (distinctions.cash) earned.push('cash');
  const saved = keepPersonnelResult('bench',{passed,cash:contract.cash,passengers:contract.queueLeft,distinctions:earned});
  put('personnel-save-note',saved ? 'Result filed in the Contract Register.' :
    'This browser could not save the result.');
  const distinctionRows = [
    [distinctions.service,'Queue Stewardship',contract.queueLeft + ' shoppers left without directions · maximum ' + DISTINCTION.queueLimit],
    [distinctions.cash,'Budget Restraint',gbp.format(contract.cash) + ' left · target ' + gbp.format(DISTINCTION.cashTarget)]
  ] as const;
  element('distinctions').replaceChildren(...distinctionRows.map(([earned,name,result]) => {
    const row = document.createElement('li');
    row.textContent = name + ' · ' + (earned ? 'Awarded' : passed ? 'Target missed' : 'Contract pass required') + ' · ' + result + '.';
    return row;
  }));
  put('decision',passed ? 'Passed. The Authority has approved the Parcel Hatch bench for continued sitting.' :
    'Contract missed. The Key Cutting bench will remain available during any appeal.');
  put('report-advice',reportAdvice(passed));
  element<HTMLDetailsElement>('report-breakdown').open = false;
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
  const queueResult = document.createElement('li');
  queueResult.textContent = 'Parcel queue — ' + contract.queueDirected + ' shown directions, ' +
    contract.queueLeft + ' left without directions, ' + contract.collectionQueue.length + ' still waiting at closing. ' +
    gbp.format(contract.foregoneReceipts) + ' in advert receipts forgone by interrupting ordinary slots. ' +
    gbp.format(contract.bookingRefunds) + ' refunded for booked airtime.' +
    (contract.queueLeft ? ' Half a Kitchen has asked whether departures qualify as repeat visits.' : '');
  element('checks').append(queueResult);
  const budget = document.createElement('li');
  const spending = STARTING_FUNDS + contract.advertReceipts - contract.cash;
  budget.textContent = 'Budget — ' + gbp.format(STARTING_FUNDS) + ' opening funds, ' +
    gbp.format(contract.advertReceipts) + ' advert receipts, ' + gbp.format(spending) +
    ' spent, ' + gbp.format(contract.cash) + ' left.';
  const visits = document.createElement('li');
  visits.textContent = 'Engineer call-outs — ' + contract.visits + ' · ' + gbp.format(contract.serviceCharges) + ' charged.';
  if (contract.bakeryResolution) {
    const bakery = document.createElement('li');
    const resolution = contract.bakeryResolution;
    bakery.textContent = resolution === 'interrupt' ? 'Bakery queue — three redirected. £20 airtime refunded.' :
      'Bakery queue — three redirected. ' + gbp.format(BAKERY_COST[resolution]) +
      ' display installed at site ' + (resolution === 'shared' ? 'E' : 'F') + '. Advert ran as booked.';
    element('checks').append(bakery);
  }
  const attention = document.createElement('li');
  attention.textContent = 'Estimated attention — ' + contract.attentionSeconds + ' person-seconds. Wayfinding does not require anyone to linger.';
  if (contract.cableDowntime) {
    const cable = document.createElement('li');
    cable.textContent = 'Shared cable offline for ' + contract.cableDowntime + ' s. Bakery customers during the outage: ' +
      contract.bakeryDirected + ' directed, ' + contract.bakeryMissed + ' missed. ' + (contract.protectedRun
        ? 'Keith has not signed the handover.'
        : 'Keith has been informed that the temporary repair is temporary.');
    element('checks').append(cable);
  }
  const filing = document.createElement('li');
  filing.textContent = 'Mrs Pritchard, The Authority · Outstanding work orders: ' + contract.orders.length +
    '. Millennium assurance: ' + (contract.millennium === 'tested' ? 'tested by Dave' : 'supplied by management') +
    '. This certificate does not constitute an endorsement.';
  element('checks').append(budget,visits,attention,filing);
  reportDialog.showModal();
}

function cancelPreview() {
  clearInterval(previewTimer);
  previewTimer = undefined;
}

function runPreview(notice: 'paid'|'replacement') {
  cancelPreview();
  running = false;
  const patrons = programmePreview(notice,contract.calmAdvert);
  const duration = Math.max(...patrons.map(person => person.watches));
  const air = element('preview-air');
  air.hidden = false;
  put('preview-air','ON TEST · ' + NOTICES[notice]);
  const card = element('preview-card');
  card.hidden = false;
  card.dataset.notice = notice;
  put('preview-headline',signContent[notice].headline);
  put('preview-copy',signContent[notice].copy);

  put('preview-summary','Practice shoppers are watching. The contract clock is paused.');
  let seconds = 0;
  function showPeople() {
    element('preview-people').replaceChildren(...patrons.map(person => {
      const row = document.createElement('li');
      const watching = seconds < person.watches;
      row.dataset.state = watching ? 'watching' : person.misses ? 'missed' : person.directed ? 'directed' : 'passed';
      const status = watching ? 'Watching · ' + seconds + ' s so far' : person.directed
        ? 'Read directions in ' + person.watches + ' s. Went to the Parcel Hatch bench.'
        : person.misses ? 'Watched ' + person.watches + ' s. The directions did not appear.'
          : person.watches ? 'Stopped for ' + person.watches + ' s.' : 'Walked past.';
      row.textContent = person.name + ' · ' + person.purpose + ' — ' + status;
      return row;
    }));
  }
  function finish() {
    cancelPreview();
    const stopped = patrons.filter(person => person.watches > 0).length;
    const looked = patrons.reduce((total,person) => total+person.watches,0);
    if (notice === 'paid') {
      put('playlist-coach','Now try directions. Compare what the collection customer does when the arrow appears.');
      put('preview-summary',stopped + ' stopped · ' + looked + ' seconds watched · 1 collection customer missed the directions. Half a Kitchen records the pause as interest.');
    } else {
      put('playlist-coach','Use the directions and advert together. Keep the starting slots or edit them below, then choose Test all three slots.');
      put('preview-summary',stopped + ' stopped · ' + looked + ' second watched · the collection customer found the Parcel Hatch bench. Try directions in Slot 1 and the advert in Slot 2, then test the full programme.');
    }
  }
  showPeople();
  render();
  previewTimer = window.setInterval(() => {
    seconds++;
    showPeople();
    if (seconds >= duration) finish();
  },1000);
}

element('try-ad').addEventListener('click', () => runPreview('paid'));
element('try-directions').addEventListener('click', () => runPreview('replacement'));

element('test').addEventListener('click',() => {
  running = false;
  tested = true;
  const test = contract.trial();
  const advice = test.wrong ? 'Your playlist still sends people to the Key Cutting bench.' :
    !test.correct ? 'Add directions to the Parcel Hatch bench.' :
    !test.paid ? 'Add Half a Kitchen if you need more paid views.' :
    'Both directions and advertising reached shoppers. Watch the live queue when you start.';
  put('test-result','15-second test · ' + test.correct + ' sent to the Parcel Hatch bench, ' +
    test.wrong + ' sent to the Key Cutting bench, ' + test.paid + ' paid views. ' + advice);
  render();
});
element('open-bakery-job').addEventListener('click', () => {
  openDesk('jobs');
  element('bakery-heading').focus();
});
for (const site of ['shared','install'] as const) {
  function compareSite() {
    chosenBakerySite = site;
    openDesk('jobs');
    put('site-description',site === 'shared'
      ? 'Site E shares screen A’s cable. Pay £45 now. If that cable breaks, both lose their live feed.'
      : 'Site F costs £75. It keeps a copy of the directions at the waiting line, so the queue can move when screen A loses its feed.');
    render();
  }
  element('site-' + site).addEventListener('click',compareSite);
  element('choose-' + site).addEventListener('change',compareSite);
}
for (const control of ['interrupt','install'] as const) {
  element('bakery-' + control).addEventListener('click', () => {
    const action = control === 'interrupt' ? control : chosenBakerySite;
    if (!action || !contract.redirectBakeryQueue(action)) return;
    running = false;
    put('bakery-result', action !== 'interrupt'
      ? 'Queue display on air. Entrance advert running as booked.'
      : 'Entrance screen showing queue directions. £20 airtime refunded.');
    render();
    const start = performance.now();
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1900;
    function moveQueue(now: number) {
      bakeryProgress = duration ? Math.max(0,Math.min(1,(now-start)/duration)) : 1;
      redrawMap();
      if (bakeryProgress < 1) bakeryFrame = requestAnimationFrame(moveQueue);
      else {
        put('bakery-result',(action !== 'interrupt' ? 'Queue display installed at ' + (action === 'shared' ? 'E' : 'F') + '. Advert kept. ' : 'Advert interrupted. £20 refunded. ') +
          '3 customers reached the waiting line. The bakery confirms that the exit is now available for exiting.');
      }
    }
    bakeryFrame = requestAnimationFrame(moveQueue);
  });
}
for (const position of ['entrance','bench'] as const) {
  element('inspect-' + position).addEventListener('click', () => { inspected = position; render(); });
}
element('edit-entrance').addEventListener('click',() => {
  openDesk('playlist');
  element('entrance').querySelector('select')?.focus();
});
element('interrupt-ad').addEventListener('click',() => {
  if (!contract.interruptAdvert()) return;
  put('interrupt-feedback','Directions on screen for the rest of this advert slot. The usual playlist resumes at the next slot.');
  render();
});
plan.addEventListener('click', event => {
  const tile = renderer.tileAt(event.clientX,event.clientY);
  if (!tile) return;
  const bounds = plan.getBoundingClientRect();
  const [x,y] = renderer.iso(entranceDisplay.x,entranceDisplay.y);
  const localX = (event.clientX-bounds.left)*plan.width/bounds.width;
  const localY = (event.clientY-bounds.top)*plan.height/bounds.height;
  const entranceHit = Math.abs(localX-x) <= 22 && localY >= y-29 && localY <= y+40;
  if (tutorial === 'choose') {
    if (entranceHit) inspectOpeningScreen();
    return;
  }
  if (tutorial !== 'done') return;
  if (entranceHit) inspected = 'entrance';
  else if (contract.benchProgramme && tile.x === benchDisplay.x && tile.y === benchDisplay.y) inspected = 'bench';
  else return;
  openDesk('players');
  render();
});
element('check-signal').addEventListener('click', () => { contract.checkBenchSignal(); render(); });
element('commission').addEventListener('click', () => { contract.commissionBench(); render(); });
function inspectOpeningScreen() {
  tutorial = 'ready';
  render();
  element('entrance').querySelector('select')?.focus();
}
element('ticket-new').addEventListener('click',inspectOpeningScreen);

function testOpeningMessage() {
  const reaction = contract.testCustomer();
  const destination = reaction.outcome === 'correct' ? newBench : reaction.outcome === 'wrong' ? oldBench : null;
  openingDestination = destination;
  openingResult = '';
  tutorial = 'walking';
  const end = destination ?? entranceDisplay;
  const route = [entranceDisplay,{x:end.x,y:entranceDisplay.y},end];
  const start = performance.now();
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2300;
  openingWalker = route[0];
  render();
  function frame(now: number) {
    const progress = duration ? Math.max(0,Math.min(1,(now-start)/duration)) : 1;
    if (progress < 1) {
      const leg = Math.min(1,Math.floor(progress*2));
      const offset = progress*2-leg;
      openingWalker = {
        x:route[leg].x + (route[leg+1].x-route[leg].x)*offset,
        y:route[leg].y + (route[leg+1].y-route[leg].y)*offset
      };
      redrawMap();
      openingFrame = requestAnimationFrame(frame);
      return;
    }
    openingWalker = null;
    contract.last = [reaction];
    openingResult = reaction.outcome === 'correct'
      ? 'Jean reached the Parcel Hatch bench (C). Staff can bring her parcel there.'
      : reaction.outcome === 'wrong' ? 'Jean waited at the Key Cutting bench (B). Her parcel went to the Parcel Hatch bench (C). The shop now has two queues of one.'
      : reaction.outcome === 'paid' ? 'Jean saw half a kitchen. She still has nowhere to collect her whole parcel.'
      : 'Jean kept the route clear by leaving it. She still needs collection directions.';
    tutorial = reaction.outcome === 'correct' ? 'arrived' : 'ready';
    render();
    element(tutorial === 'arrived' ? 'opening-ad' : 'tutorial-action').focus({preventScroll:true});
  }
  openingFrame = requestAnimationFrame(frame);
}

function openPlaylist() {
  tutorial = 'done';
  openDesk('playlist');
  programmeUI();
  render();
  if (triedOpeningBooking.size === 2) {
    put('playlist-coach','Give both messages time on the entrance screen. Each of these three slots lasts five seconds.');
    element('entrance').querySelector('select')?.focus();
  } else element('try-ad').focus();
}
element('tutorial-action').addEventListener('click', () => {
  if (tutorial === 'ready') testOpeningMessage();
  else if (tutorial === 'arrived') openPlaylist();
});
element('tutorial-skip').addEventListener('click',openPlaylist);
for (const [id,notice] of [['opening-ad','paid'],['opening-directions','replacement']] as const) {
  element(id).addEventListener('click', () => {
    openingBooking = notice;
    triedOpeningBooking.add(notice);
    put('opening-booking-result',notice === 'paid'
      ? 'One shopper watched the advert. One parcel customer is still waiting at screen A. Half a Kitchen confirms the screen is working.'
      : 'The parcel customer followed the arrow to the Parcel Hatch bench. The advert earned no views.');
    render();
  });
}

for (const id of ['reboot','defer']) element(id).addEventListener('click', () => {
  contract.recoverWindows(id === 'defer'); render();
});
element('temporary-arrow').addEventListener('click',() => {
  contract.placeTemporaryArrow();
  render();
});
for (const action of ['patch','protect','clean'] as const) element(action).addEventListener('click', () => {
  if (inspected) contract.dispatch(inspected,action);
  render();
});
element('calm').addEventListener('click', () => {
  contract.calmAdvert = true;
  contract.lastService = 'Calmer film approved. The kitchen will now be approached at walking pace.';
  render();
});
buyButton.addEventListener('click',() => {
  if (!contract.buyScreen()) return;
  world.screens.push(makeScreen(benchDisplay));
  for (const x of [9,10,11]) world.cables.set(x + ',7','conduit');
  inspected = 'bench';
  put('test-result','RP-02 installed. Check its signal and commission it in the player register.');
  programmeUI();
  render();
});
for (const response of ['test','declare'] as const) {
  element('millennium-' + response).addEventListener('click', () => {
    if (!contract.answerMillennium(response === 'test')) return;
    put('millennium-result',response === 'test'
      ? 'Dave checked the clock and disabled automatic restarts for the shift. Choose Resume countdown to continue.'
      : 'Graham has signed the assurance. Scheduled restarts remain in place. Choose Resume countdown to continue.');
    render();
    startButton.focus();
  });
}
element('start-from-playlist').addEventListener('click', () => startButton.click());
startButton.addEventListener('click',() => {
  if (previewTimer !== undefined) {
    cancelPreview();
    element('preview-people').replaceChildren();
    element('preview-air').hidden = element('preview-card').hidden = true;
    put('preview-summary','Preview ended when the shift started.');
  }
  contractStarted = true;
  running = true;
  render();
});
pauseButton.addEventListener('click',() => { running = false; render(); });
speedButton.addEventListener('click',() => { fast = !fast; render(); });
element('again').addEventListener('click', () => {
  reset([...contract.programme]);
  startButton.focus();
});
const restartBenchDialog = element<HTMLDialogElement>('restart-bench-dialog');
let resumeAfterRestartPrompt = false;
element('reset').addEventListener('click', () => {
  const initial = new BenchContract();
  const changed = contractStarted || openingResult || tested || contract.benchProgramme ||
    contract.programme.some((notice,index) => notice !== initial.programme[index]);
  if (!changed || contract.closed) {
    reset();
    return;
  }
  resumeAfterRestartPrompt = running;
  running = false;
  render();
  restartBenchDialog.returnValue = 'keep';
  restartBenchDialog.showModal();
});
restartBenchDialog.addEventListener('close', () => {
  if (restartBenchDialog.returnValue === 'restart') reset();
  else {
    running = resumeAfterRestartPrompt;
    render();
  }
});
element('practice').addEventListener('click',() => {
  practice = running = true;
  practiceSeconds = contract.elapsed;
  reportDialog.close();
  render();
});
const titleGuide = element<HTMLDialogElement>('title-guide');
element('title-help').addEventListener('click', () => titleGuide.showModal());
const guide = element<HTMLDialogElement>('game-guide');
element('game-help').addEventListener('click', () => {
  running = false;
  render();
  guide.showModal();
});
let benchInProgress = false;

function showPersonnelFile() {
  const canReturn = benchInProgress && !contract.closed;
  put('enter-game',canReturn ? '▶ Return to A Bench Too Far' : '▶ Start first shift');
  for (const id of ['bench','station'] as const) {
    const record = readPersonnel(id);
    const summary = element('personnel-' + id);
    summary.hidden = !record;
    put('play-' + id,id === 'bench' ?
      canReturn ? 'Return to A Bench Too Far' : record ? 'Replay A Bench Too Far' : 'Play A Bench Too Far' :
      record ? 'Replay Platform Indifference' : 'Play Platform Indifference');
    if (!record) continue;
    const names = {service:'Queue Stewardship',cash:'Budget Restraint',joint:'Joint commendation'};
    const line = document.createElement('p');
    const stats = id === 'bench' ? record.best.passengers + ' left without directions' :
      record.best.passengers + '/24 caught a train';
    line.textContent = 'Best result · ' + (record.best.passed ? 'Passed' : 'Further action') +
      ' · ' + stats + ' · ' + gbp.format(record.best.cash) + ' left';
    const distinctions = document.createElement('p');
    distinctions.textContent = record.earned.length ? 'Earned · ' + record.earned.map(item => names[item]).join(', ') :
      'No distinctions filed yet.';
    const next = document.createElement('p');
    next.textContent = id === 'station' ? record.earned.includes('joint') ? '' :
      'Replay challenge: get everyone aboard and let both adverts run in full.' :
      !record.earned.includes('service') ? 'Replay challenge: pass with no more than 12 shoppers leaving without directions.' :
      !record.earned.includes('cash') ? 'Replay challenge: pass with at least £875 left.' : '';
    summary.replaceChildren(line,distinctions);
    if (next.textContent) summary.append(next);
  }
}

function openBenchContract() {
  if (contract.closed) reset();
  benchInProgress = true;
  element('title-screen').hidden = true;
  element('game-screen').hidden = false;
  render();
  const focus = tutorial === 'choose' ? 'ticket-new' : tutorial === 'done' ? 'start' : 'game-help';
  element(focus).focus();
}
for (const id of ['enter-game','play-bench']) element(id).addEventListener('click',openBenchContract);
function showGameHome(showRegister: boolean) {
  running = false;
  render();
  element('game-screen').hidden = true;
  element('title-screen').hidden = false;
  showPersonnelFile();
  const target = element(showRegister ? 'register-heading' : 'enter-game');
  target.focus();
  if (showRegister) target.scrollIntoView({block:'start'});
}
element('game-home').addEventListener('click', () => showGameHome(false));
element('game-register').addEventListener('click', () => showGameHome(true));
if (location.protocol === 'file:') {
  element('estate-link').hidden = true;
  element('report-station').hidden = true;
}

for (const help of document.querySelectorAll('.distinction-goals')) {
  help.textContent = 'Pass the contract to qualify. Queue Stewardship: at most ' + DISTINCTION.queueLimit +
    ' parcel shoppers leave without directions. Budget Restraint: finish with ' +
    gbp.format(DISTINCTION.cashTarget) + ' or more.';
}

reset();
put('contract-targets', 'Guide at least ' + TARGET.correct + ' shoppers to the Parcel Hatch bench and earn ' + TARGET.paid +
  ' paid views by showing adverts. Send at most ' + TARGET.wrong + ' to the Key Cutting bench and let at most ' +
  PARCEL_QUEUE_LIMIT + ' leave without directions.');
showPersonnelFile();
window.addEventListener('pageshow',showPersonnelFile);
window.addEventListener('storage',showPersonnelFile);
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
    const hadMemo = Boolean(contract.millennium);
    contract.tick();
    updateParcelWalkers();
    if (!hadMemo && contract.millennium === 'pending') {
      running = false;
      openDesk('jobs');
      render();
      element('millennium-heading').focus();
    }
    if (contract.bookingPending) {
      running = false;
      render();
      element('keep-booking').focus();
    }
    if (contract.closed) showReport();
    else if (contract.orders.length > previous) {
      running = false;
      put('service-feedback','');
      const latest = contract.orders.at(-1);
      if (latest) inspected = latest.screen;
      openDesk('players');
      element('desk-players').focus();
    }
  }
  render();
},100);
