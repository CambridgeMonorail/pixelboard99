const station = new StationContract();
let stationRunning = false;
let segmentStarted = 0;
let pausedFraction = 0;
let walkFrame = 0;
const reducedStationMotion = matchMedia('(prefers-reduced-motion: reduce)');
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
const stationMap = new StationMap(stationRenderer,stationCanvas);
const stationDevices = ['entrance','concourse','junction'] as const;
let selectedDevice: typeof stationDevices[number]|null = null;
for (const device of stationDevices) {
  const pin = stationElement('pin-' + device);
  const [x,y] = stationMap.cameraPoint(STATION_MAP[device]);
  pin.style.left = x/stationCanvas.width*100 + '%';
  pin.style.top = y/stationCanvas.height*100 + '%';
  pin.addEventListener('click',() => {
    selectedDevice = device;
    showStation();
    const control = stationElement<HTMLButtonElement>(device === 'junction' && !station.junction ?
      'hire-junction' : 'update-' + device);
    if (!control.disabled) control.focus({preventScroll:matchMedia('(min-width:821px)').matches});
  });
}


function drawStation(now = performance.now()) {
  const fraction = reducedStationMotion.matches ? 0 : stationRunning ?
    Math.max(0,Math.min(1,(now-segmentStarted)/1000)) : pausedFraction;
  stationMap.draw(station,station.elapsed+fraction);
}

function animateStation(now:number) {
  drawStation(now);
  if (stationRunning) walkFrame = requestAnimationFrame(animateStation);
}

function departureRecap() {
  const list = stationElement('departure-recap');
  list.replaceChildren(...station.outcomes.map((result,index) => {
    const line = document.createElement('li');
    const train = document.createElement('strong');
    train.textContent = DEPARTURES[index].train;
    const advert = result.refunded ? 'You cut the advert and refunded £' + result.refunded + '.'
      : 'You let Half a Kitchen’s advert run in full.';
    const people = result.held || result.lateRelease
      ? [result.held ? result.held + ' still waiting at the entrance. The queue has retained its shape.' : '',
        result.lateRelease ? result.lateRelease + ' still walking when the train left.' : ''].filter(Boolean).join(' ')
      : result.crossing
      ? result.crossing + (result.crossing === 1 ? ' passenger was' : ' passengers were') + ' still crossing when the train left. The call was heard in full.'
      : result.rescued ? 'Your recall got ' + result.rescued + (result.rescued === 1 ? ' passenger' : ' passengers') + ' aboard.'
      : result.missed === 0 ? 'Everyone caught the train.'
      : result.missed + (result.missed === 1 ? ' passenger waited' : ' passengers waited') + ' at a platform without a train.';
    line.append(train,document.createTextNode(' ' + advert + ' ' + people));
    return line;
  }));
}

function stationReplayHint() {
  const second = station.outcomes[1];
  if (second.crossing) return 'Try calling the queue across sooner. The last group needs time to walk, even after the announcement has been approved.';
  if (second.missed) return 'Try a junction display for the 14:28. It can send passengers to the right platform while the concourse advert is still running.';
  if (station.outcomes.some(result => result.refunded)) return 'Try getting all 24 aboard while both adverts run in full. Half a Kitchen will submit its own congratulations.';
  if (station.outcomes[0].missed) return 'Try updating the entrance board before the 14:20 countdown. The first passengers read it as they come in.';
  return 'Both trains got everyone aboard. The next contract has a countdown the council approved four seconds too late.';
}

function showStation() {
  const departure = station.departure;
  const junction = station.junction;
  stationText('round-number','Departure ' + (station.round+1) + ' / ' + DEPARTURES.length);
  stationText('station-brief','The ' + departure.train + ' has moved to Platform ' + departure.platform);
  stationText('station-instructions',station.round === 0
    ? 'Get at least nine of twelve passengers onto each train. The first passengers come through the entrance. The concourse board has a paid booking. You can change the signs before starting the clock.'
    : 'The concourse gets the first four arrivals and its advert runs until four seconds before departure. Your cash and signs carry over. The junction is the last display passengers see.');
  const later = station.round === 0 && !station.closed;
  document.getElementById('later-today')!.hidden = !later;
  if (later) {
    const next = DEPARTURES[1];
    stationText('later-booking', 'Half a Kitchen has booked the concourse board for the ' +
      next.train + '. Cancelling that advert costs £' + next.refund + '.');
    const afterRefund = station.cash - departure.refund;
    stationText('later-affordability', station.advertOn && afterRefund >= 0 && afterRefund < next.refund
      ? 'Refund this advert for £' + departure.refund + ' and you’ll have £' + afterRefund + ' left, £' +
        (next.refund - afterRefund) + ' short of the next refund.'
      : station.cash < next.refund ? 'You’re £' + (next.refund - station.cash) + ' short of the next refund.' : '');
  }
  stationText('station-next', station.closed ? station.final ? 'Read the certificate, then replay or play Midnight.' :
    'Read the report, then choose Prepare the second departure.' :
    station.holdingEntrance ? (stationRunning ? 'Publish the platform to release the entrance queue. Allow 3 seconds to walk.' :
      station.holdingCount ? 'Publish the platform and resume the countdown to move the entrance queue.' :
        'Run the countdown to let arrivals gather at the entrance.') :
    station.wrongQueue ? 'Check the recall panel to see who can still reach the train.' :
    stationRunning ? 'Watch the platform queues. Pause if you need time to decide.' :
    station.elapsed ? 'Change a board or choose Resume countdown.' :
    'Update the signs or hold arrivals, then choose Start departure countdown.');
  stationText('station-clock',String(STATION_DURATION - station.elapsed) + ' s');
  stationText('station-speed',station.closed ? 'Train departed' : stationRunning ? 'Countdown running' : 'Countdown paused');
  stationText('station-toggle',stationRunning ? 'Pause countdown' : station.elapsed || pausedFraction ? 'Resume countdown' : 'Start departure countdown');
  stationText('board-entrance',station.holdingEntrance ? 'Wait here for platform details' : departure.train + ' · Platform ' + station.boards.entrance);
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
  const crossing = station.crossingCount;
  const remaining = STATION_DURATION - station.elapsed;
  stationText('station-counts',station.directed + (station.closed ? ' caught the train · ' : ' at the correct platform · ') +
    (station.closed ? (station.outcomes.at(-1)?.missed ?? station.missed) + ' missed it' : station.wrongQueue + ' at the wrong platform' +
      (crossing ? ' · ' + crossing + ' crossing' : '')) + ' · £' + station.cash + ' left');
  stationElement('recall-box').hidden = station.closed || (!station.wrongQueue && !crossing);
  const recallControl = stationElement<HTMLButtonElement>('recall-queue');
  recallControl.hidden = !station.wrongQueue;
  recallControl.disabled = station.closed || (station.advertOn && station.cash < departure.refund);
  stationText('recall-queue',station.advertOn ? 'Call them across · refund £' + departure.refund :
    'Call them across · free');
  const estimate = station.recallEstimate;
  const canMakeIt = station.recallCanMakeIt;
  const crossingWarning = !station.wrongQueue || canMakeIt === station.wrongQueue ? '' :
    canMakeIt ? ' Only ' + canMakeIt + ' of ' + station.wrongQueue + ' can make it.' :
      ' Anyone called now will miss the train.';
  stationText('recall-detail',(station.wrongQueue ? station.wrongQueue + ' waiting on the wrong platform. The whole group needs ' +
    estimate + ' s to cross. ' : '') + (crossing ? crossing + ' called across. ' : '') +
    remaining + ' s until departure.' + crossingWarning +
    (station.advertOn && recallControl.disabled ? ' There is not enough cash to interrupt the advert.' : ''));

  stationElement<HTMLButtonElement>('station-toggle').disabled = station.closed;
  stationElement<HTMLButtonElement>('update-entrance').disabled = station.closed || (!station.holdingEntrance && station.boards.entrance === departure.platform);
  stationElement<HTMLButtonElement>('hold-entrance').disabled = station.closed || station.holdingEntrance;
  stationText('update-entrance', station.holdingEntrance ? 'Publish Platform ' + departure.platform + ' and release queue' : 'Update entrance · free');
  stationElement('holding-map').hidden = !station.holdingEntrance && !station.lastRelease;
  stationText('holding-map', station.holdingEntrance ? station.holdingCount + ' waiting at entrance' : station.lastRelease + ' released from entrance');
  stationElement<HTMLButtonElement>('update-concourse').disabled = station.closed ||
    (station.advertOn ? station.cash < departure.refund : station.boards.concourse === departure.platform);
  stationElement<HTMLButtonElement>('hire-junction').disabled = station.closed || !!junction || station.cash < JUNCTION_COST;
  stationElement('hire-junction').hidden = !!junction;
  stationElement('update-junction').hidden = !junction || station.closed;
  stationElement<HTMLButtonElement>('update-junction').disabled = !!junction?.on && junction.platform === departure.platform;
  stationElement('off-junction').hidden = !junction?.on || station.closed;
  stationText('pin-entrance-content',station.holdingEntrance ? 'WAIT HERE' : 'PLAT ' + station.boards.entrance);
  stationText('pin-concourse-content',station.advertOn ? 'ADVERT' : 'PLAT ' + station.boards.concourse);
  stationElement('pin-concourse').dataset.state = station.advertOn ? 'advert' : 'directions';
  stationText('pin-junction-content',station.junctionOn ? 'PLAT ' + junction?.platform :
    !junction ? 'SITE' : junction.on ? 'SETUP' : 'OFF');
  stationElement('pin-junction').dataset.state = junction ? 'display' : 'empty';
  for (const device of stationDevices) {
    stationElement('pin-' + device).setAttribute('aria-pressed',String(selectedDevice === device));
    stationElement('update-' + device).classList.toggle('selected-device',selectedDevice === device);
  }
  stationElement('hire-junction').classList.toggle('selected-device',selectedDevice === 'junction');
  stationText('station-selection',selectedDevice ? 'Selected: ' + (selectedDevice === 'junction' ?
    'junction display.' : selectedDevice + ' board.') : '');
  stationElement('station-report').hidden = !station.closed;
  stationElement('next-departure').hidden = station.final;
  stationElement('station-next-actions').hidden = !station.final;
  if (station.closed) {
    const caught = station.outcomes.map((result,index) => DEPARTURES[index].train + ' ' + result.directed + '/12').join(' · ');
    const passed = station.outcomes.every(result => result.directed >= STATION_TARGET);
    stationText('report-heading',station.final ? 'Certificate of Adequacy' : 'First departure report');
    departureRecap();
    if (station.final) stationText('station-replay-hint',stationReplayHint());
    stationText('station-report-text',(station.final ? passed ? 'Contract discharged. ' : 'Contract retained for further action. ' : '') +
      caught + ' caught the train. £' + station.cash + ' left. £' + station.refunded + ' paid in advert refunds.');
    stationText('station-distinction',station.crossingCount ?
      'The station confirms that the announcement was made in time to be heard.' : station.final && station.outcomes.every(result => result.missed === 0 && result.refunded === 0)
      ? 'Joint commendation. Everyone caught a train and both adverts ran in full.' : station.missed
      ? 'The unserved platform reports an orderly queue for the absence of a train.' : 'The passengers have departed. The paperwork remains on site.');
  }
  drawStation();
}

const stationActions = {
  'hold-entrance': () => station.holdEntrance(),
  'update-entrance': () => station.publish('entrance'),
  'update-concourse': () => station.publish('concourse'),
  'hire-junction': () => station.hireJunction(),
  'update-junction': () => station.updateJunction(),
  'off-junction': () => station.switchOffJunction(),
  'recall-queue': () => {
    if (!station.recallQueue()) return false;
    stationText('station-event','Passengers are crossing. The dot-matrix printer is still issuing the notice telling them to move.');
    return true;
  }
};
const stationActionNotes: Record<string,() => string> = {
  'hold-entrance': () => 'Entrance board asks new arrivals to wait. The advert continues its duties.',
  'update-entrance': () => station.lastRelease ? station.lastRelease + ' released towards Platform ' + station.departure.platform + '. The entrance is clear for further waiting.' : 'The entrance board now sends new arrivals to Platform ' + station.departure.platform + '.',
  'update-concourse': () => 'The concourse board now shows Platform ' + station.departure.platform + '.',
  'hire-junction': () => 'Junction display ordered. It will be ready after 4 seconds on the countdown.',
  'update-junction': () => 'The junction display now points to Platform ' + station.departure.platform + '.',
  'off-junction': () => 'Junction display switched off. It remains available for inspection.'
};
for (const [id,act] of Object.entries(stationActions)) {
  stationElement(id).addEventListener('click',() => {
    if (!act()) return;
    const note = stationActionNotes[id]?.();
    if (note) stationText('station-event',note);
    showStation();
  });
}
stationElement('next-departure').addEventListener('click',() => {
  if (!station.nextDeparture()) return;
  pausedFraction = 0;
  selectedDevice = null;
  stationText('station-event','The station has successfully moved the train back to where passengers were originally told to stand.');
  showStation();
  stationElement('station-toggle').focus();
});
stationElement('station-toggle').addEventListener('click',() => {
  stationRunning = !stationRunning;
  if (stationRunning) {
    segmentStarted = performance.now()-pausedFraction*1000;
    stationTimer = window.setTimeout(advanceStation,(1-pausedFraction)*1000);
    if (!reducedStationMotion.matches) walkFrame = requestAnimationFrame(animateStation);
  } else {
    pausedFraction = Math.max(0,Math.min(1,(performance.now()-segmentStarted)/1000));
    clearTimeout(stationTimer);
    cancelAnimationFrame(walkFrame);
  }
  showStation();
});

function advanceStation() {
  station.tick();
  pausedFraction = 0;
  segmentStarted = performance.now();
  if (station.closed) {
    stationText('station-event','The ' + station.departure.train + ' departed with ' + station.directed + ' of 12 passengers.');
  } else if (station.last) {
    const {board,platform} = station.last;
    stationText('station-event',(board === 'entrance' ? 'Entrance' : 'Concourse') +
      ' passenger reached Platform ' + platform + (platform === station.departure.platform ? '.' :
        '. There is still no train. The queue is proceeding in good order.'));
  }
  if (station.closed) {
    if (station.final) {
      const passed = station.outcomes.every(result => result.directed >= STATION_TARGET);
      const joint = station.outcomes.every(result => result.missed === 0 && result.refunded === 0);
      const passengers = station.outcomes.reduce((sum,result) => sum+result.directed,0);
      const saved = keepPersonnelResult('station',{passed,cash:station.cash,passengers,distinctions:joint ? ['joint'] : []});
      stationText('station-save-note',saved ? 'Result filed in the Contract Register.' : 'This browser could not save the result.');
    }
    stationRunning = false;
    clearTimeout(stationTimer);
    cancelAnimationFrame(walkFrame);
  }
  showStation();
  if (station.closed) stationElement('report-heading').focus();
  else stationTimer = window.setTimeout(advanceStation,1000);
}
showStation();
