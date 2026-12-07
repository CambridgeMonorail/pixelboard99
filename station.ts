const station = new StationContract();
let stationRunning = false;
let travellerNumber = 0;
let stationTimer: number | undefined;

function stationElement<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing ' + id);
  return node as T;
}

function stationText(id: string, value: string) {
  const node = stationElement(id);
  if (node.textContent !== value) node.textContent = value;
}

const stationCanvas = stationElement<HTMLCanvasElement>('station-canvas');
const stationRenderer = new VenueRenderer(stationCanvas);
const stationWorld = new Simulation('kings');
stationWorld.visitors = [];
const stationContext = stationCanvas.getContext('2d')!;
const boardPoints = {entrance:{x:4,y:8},concourse:{x:8,y:4}};
const platformPoints = {1:{x:5,y:11},2:{x:11,y:7}};
const junctionPoint = {x:8,y:8};

function mapLabel(point:Point, label:string, active:boolean) {
  const [x,y] = stationRenderer.iso(point.x,point.y);
  const ctx = stationContext;
  ctx.font = 'bold 20px monospace';
  const width = ctx.measureText(label).width;
  ctx.fillStyle = active ? '#efd182' : '#203930';
  ctx.fillRect(x-width/2-5,y-32,width+10,26);
  ctx.fillStyle = active ? '#203930' : '#fff4cf';
  ctx.textAlign = 'center';
  ctx.fillText(label,x,y-12);
}

function drawStation() {
  stationWorld.screens = [boardPoints.entrance,boardPoints.concourse,...(station.junctionOn ? [junctionPoint] : [])]
    .map(point => ({...point,kind:'commercial',player:'industrial',content:'balanced',fault:'',connected:true,glare:false}));
  stationRenderer.draw(stationWorld,null,null);
  mapLabel(boardPoints.entrance,'A',station.boards.entrance === station.departure.platform);
  mapLabel(boardPoints.concourse,'B',!station.advertOn && station.boards.concourse === station.departure.platform);
  mapLabel(junctionPoint,'Junction',station.junctionOn);
  for (const platform of [1,2] as const) mapLabel(platformPoints[platform],'Platform ' + platform,platform === station.departure.platform);
}

function showStation() {
  const departure = station.departure;
  const junction = station.junction;
  stationText('round-number','Departure ' + (station.round+1) + ' / ' + DEPARTURES.length);
  stationText('station-brief','The ' + departure.train + ' has moved to Platform ' + departure.platform);
  stationText('station-instructions',station.round === 0
    ? 'Get at least nine of twelve passengers onto each train. The first passengers come through the entrance. The concourse board has a paid booking. You can change the signs before starting the clock.'
    : 'The concourse gets the first four arrivals. Your cash and signs carry over, including any directions left on the junction display. It is the last sign passengers see.');
  stationText('station-clock',String(STATION_DURATION - station.elapsed) + ' s');
  stationText('station-speed',station.closed ? 'Train departed' : stationRunning ? 'Rush running' : 'Rush paused');
  stationText('station-toggle',stationRunning ? 'Pause rush' : station.elapsed ? 'Resume rush' : 'Start the rush');
  stationText('board-entrance',departure.train + ' · Platform ' + station.boards.entrance);
  stationText('board-concourse',station.advertOn ? 'Half a Kitchen · Paid advert · ' + (departure.advertSeconds-station.elapsed) + ' s'
    : departure.train + ' · Platform ' + station.boards.concourse);
  stationText('junction',!junction ? 'Junction display · available to hire' : !junction.on ? 'Junction display · off' :
    station.junctionOn ? 'Junction display · Platform ' + junction.platform :
    'Junction display · ready in ' + (junction.readyAt-station.elapsed) + ' s');
  for (const platform of [1,2] as const) stationText('platform-'+platform,
    platform === departure.platform ? 'Train departs here' : 'No train');
  stationText('update-concourse',station.advertOn ? 'Update concourse · refund £' + departure.refund : 'Update concourse · free');
  stationText('advice',station.advertOn && station.cash < departure.refund ?
    'The refund costs more than you have left. Wait for the advert to finish or redirect people at the junction.' : '');
  stationText('station-counts',station.directed + (station.closed ? ' caught the train · ' : ' at the correct platform · ') +
    station.missed + (station.closed ? ' missed it · £' : ' at the wrong platform · £') + station.cash + ' left');

  stationElement<HTMLButtonElement>('station-toggle').disabled = station.closed;
  stationElement<HTMLButtonElement>('update-entrance').disabled = station.closed || station.boards.entrance === departure.platform;
  stationElement<HTMLButtonElement>('update-concourse').disabled = station.closed ||
    (station.advertOn ? station.cash < departure.refund : station.boards.concourse === departure.platform);
  stationElement<HTMLButtonElement>('hire-junction').disabled = station.closed || !!junction || station.cash < JUNCTION_COST;
  stationElement('hire-junction').hidden = !!junction;
  stationElement('update-junction').hidden = !junction || station.closed;
  stationElement<HTMLButtonElement>('update-junction').disabled = !!junction?.on && junction.platform === departure.platform;
  stationElement('off-junction').hidden = !junction?.on || station.closed;
  stationElement('station-report').hidden = !station.closed;
  stationElement('next-departure').hidden = station.final;
  stationElement('station-replay').hidden = !station.final;
  if (station.closed) {
    const caught = station.outcomes.map((result,index) => DEPARTURES[index].train + ' ' + result.directed + '/12').join(' · ');
    const passed = station.outcomes.every(result => result.directed >= STATION_TARGET);
    stationText('report-heading',station.final ? 'Certificate of Adequacy' : 'First departure report');
    stationText('station-report-text',(station.final ? passed ? 'Contract discharged. ' : 'Contract retained for further action. ' : '') +
      caught + ' caught the train. £' + station.cash + ' left. £' + station.refunded + ' paid in advert refunds.');
    stationText('station-distinction',station.final && station.outcomes.every(result => result.missed === 0 && result.refunded === 0)
      ? 'Joint commendation. Everyone caught a train and both adverts ran in full.' : station.missed
      ? 'The unserved platform reports an orderly queue for the absence of a train.' : 'The passengers have departed. The paperwork remains on site.');
  }
  drawStation();
}

function showPassenger(board:StationBoard, platform:Platform) {
  const passenger = document.createElement('span');
  const start = boardPoints[board];
  const end = platformPoints[platform];
  const [startX,startY] = stationRenderer.iso(start.x,start.y);
  const [endX,endY] = stationRenderer.iso(end.x,end.y);
  travellerNumber++;
  passenger.className = 'passenger';
  passenger.style.setProperty('--start-x',startX/stationCanvas.width*100 + '%');
  passenger.style.setProperty('--start-y',startY/stationCanvas.height*100 + '%');
  passenger.style.setProperty('--end-x',(endX+(travellerNumber%6-2)*15)/stationCanvas.width*100 + '%');
  passenger.style.setProperty('--end-y',(endY+Math.floor(travellerNumber/6)*12)/stationCanvas.height*100 + '%');
  passenger.style.setProperty('--coat',board === 'entrance' ? '#d08166' : '#6ca5af');
  stationElement('station-track').append(passenger);
  stationText('station-event',(board === 'entrance' ? 'Entrance' : 'Concourse') +
    ' passenger heads to Platform ' + platform + (platform === station.departure.platform ? '.' : '. The old information is still winning.'));
}

const stationActions = {
  'update-entrance': () => station.publish('entrance'),
  'update-concourse': () => station.publish('concourse'),
  'hire-junction': () => station.hireJunction(),
  'update-junction': () => station.updateJunction(),
  'off-junction': () => station.switchOffJunction()
};
for (const [id,act] of Object.entries(stationActions)) {
  stationElement(id).addEventListener('click',() => { if (act()) showStation(); });
}
stationElement('next-departure').addEventListener('click',() => {
  if (!station.nextDeparture()) return;
  for (const passenger of document.querySelectorAll('#station-track .passenger')) passenger.remove();
  travellerNumber = 0;
  stationText('station-event','The station has successfully moved the train back to where passengers were originally told to stand.');
  showStation();
  stationElement('station-toggle').focus();
});
stationElement('station-toggle').addEventListener('click',() => {
  stationRunning = !stationRunning;
  if (stationRunning) stationTimer = window.setInterval(advanceStation,1000);
  else clearInterval(stationTimer);
  showStation();
});

function advanceStation() {
  station.tick();
  if (station.last) showPassenger(station.last.board,station.last.platform);
  if (station.closed) {
    stationRunning = false;
    clearInterval(stationTimer);
  }
  showStation();
  if (station.closed) stationElement('report-heading').focus();
}
showStation();
