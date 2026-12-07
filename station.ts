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

function showStation() {
  stationText('station-clock',String(STATION_DURATION - station.elapsed) + ' s');
  stationText('station-speed',station.closed ? 'Train departed' : stationRunning ? 'Rush running' : 'Rush paused');
  stationText('station-toggle',stationRunning ? 'Pause rush' : station.elapsed ? 'Resume rush' : 'Start the rush');
  stationText('board-entrance',station.entranceUpdated ? '14:20 · Platform 2' : '14:20 · Platform 1');
  stationText('board-concourse',station.concourseUpdated ? '14:20 · Platform 2' :
    station.advertOn ? 'Half a Kitchen · Paid advert · ' + (STATION_AD_END-station.elapsed) + ' s' : '14:20 · Platform 1');
  stationText('junction',station.junctionOn ? 'Junction display · Platform 2' : station.junctionReadyAt === null
    ? 'Junction display · available to hire' : 'Junction display · ready in ' + (station.junctionReadyAt-station.elapsed) + ' s');
  stationText('update-concourse',station.advertOn ? 'Update concourse · refund £20' : 'Update concourse · free');
  stationText('station-counts',station.directed + (station.closed ? ' caught the train · ' : ' reached Platform 2 · ') +
    station.missed + (station.closed ? ' missed it · £' : ' went to Platform 1 · £') + station.cash + ' left');

  stationElement<HTMLButtonElement>('station-toggle').disabled = station.closed;
  stationElement<HTMLButtonElement>('update-entrance').disabled = station.closed || station.entranceUpdated;
  stationElement<HTMLButtonElement>('update-concourse').disabled = station.closed || station.concourseUpdated;
  stationElement<HTMLButtonElement>('hire-junction').disabled = station.closed || station.junctionReadyAt !== null || station.cash < JUNCTION_COST;
  stationElement('station-report').hidden = !station.closed;
  if (station.closed) {
    stationText('station-distinction',station.directed === STATION_ARRIVALS.length && !station.refunded
      ? 'Joint commendation: everyone reached the train and the advert ran in full.'
      : 'Advert booking: ' + (station.refunded ? 'interrupted and refunded.' : 'ran in full.'));
    stationText('station-report-text',(station.directed >= STATION_TARGET ? 'Contract discharged. ' : 'Contract retained for further action. ') +
      station.directed + ' of ' + STATION_ARRIVALS.length + ' passengers caught the train. £' +
      station.refunded + ' refunded, £' + (station.junctionReadyAt === null ? 0 : JUNCTION_COST) +
      ' spent on the junction display. ' + (station.missed ? 'Platform 1 reports an orderly queue for the absence of a train.' :
      'The passengers have departed. The paperwork remains on site.'));
  }
}

function showPassenger(board:StationBoard, platform:1|2) {
  const passenger = document.createElement('span');
  travellerNumber++;
  passenger.className = 'passenger';
  const left = (platform === 1 ? 12 : 62) + (travellerNumber % 6) * 5;
  passenger.style.setProperty('--start',board === 'entrance' ? '25%' : '75%');
  passenger.style.setProperty('--end',left + '%');
  passenger.style.setProperty('--coat',board === 'entrance' ? '#b65046' : '#386c76');
  stationElement('station-track').append(passenger);
  stationText('station-event',(board === 'entrance' ? 'Entrance' : 'Concourse') +
    ' passenger heads to Platform ' + platform + (platform === 1 ? '. The old information is still winning.' : '.'));
}

for (const board of ['entrance','concourse'] as const) {
  stationElement('update-' + board).addEventListener('click',() => {
    if (station.publish(board)) showStation();
  });
}
stationElement('hire-junction').addEventListener('click',() => {
  if (station.hireJunction()) showStation();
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
  showStation();
  if (station.closed) {
    stationRunning = false;
    clearInterval(stationTimer);
    stationElement('report-heading').focus();
  }
}

showStation();
