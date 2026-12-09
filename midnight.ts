const MANUAL_RESPONSE_MS = 750;
const REPORT_DELAY_MS = 1800;
let midnight = new MidnightContract();
let countdownStartedAt: number|null = null;
let animation = 0;
let midnightAnnounced = false;
let confettiTestAnnounced = false;
let reportOpen = false;

function midnightElement<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}
function midnightText(id: string,text: string) {
  const element = midnightElement(id);
  if (element.textContent !== text) element.textContent = text;
}

const square = midnightElement<HTMLCanvasElement>('square-map');
const squareSize = {width:square.width,height:square.height};
const squareRenderer = new VenueRenderer(square);
// Reuse the visitor sprites at the square’s own canvas size.
square.width = squareSize.width;
square.height = squareSize.height;
const squareContext = square.getContext('2d')!;
const coats = ['#9f5963','#9289a5','#c7a270','#678e9d','#758e73'];

function drawSquare(cheering: boolean) {
  const c = squareContext;
  c.fillStyle = '#192727';
  c.fillRect(0,0,square.width,square.height);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 10; x++) {
      const cx = 360 + (x-y-1)*30;
      const cy = 78 + (x+y)*14;
      c.beginPath();
      c.moveTo(cx-30,cy);
      c.lineTo(cx,cy-14);
      c.lineTo(cx+30,cy);
      c.lineTo(cx,cy+14);
      c.closePath();
      c.fillStyle = (x+y)%2 ? '#52605b' : '#57645e';
      c.fill();
      c.strokeStyle = '#45534f';
      c.stroke();
    }
  }
  c.fillStyle = '#9b7552';
  c.fillRect(118,165,82,15);
  c.fillStyle = '#fff1bd';
  c.font = 'bold 9px monospace';
  c.textAlign = 'center';
  c.fillText('CONFETTI POST',159,176);
  c.fillStyle = '#634c3a';
  c.fillRect(503,201,76,32);
  c.fillStyle = '#a17a50';
  c.fillRect(503,201,76,8);
  c.fillStyle = '#fff1bd';
  c.fillText('SPARE 2000',541,223);

  if (cheering && midnight.confettiEnabled) {
    for (let piece = 0; piece < 28; piece++) {
      c.fillStyle = ['#eac887','#9bc7bd','#be7884'][piece%3];
      c.fillRect(205 + piece*79%300,120 + piece*43%94,3,2);
    }
  }
  c.fillStyle = '#303e42';
  c.fillRect(317,68,19,82);
  c.fillRect(391,68,19,75);
  c.fillStyle = '#958e72';
  c.fillRect(304,145,44,5);
  c.fillRect(381,140,42,5);
  for (const [x,y] of [[153,173],[518,175],[238,235],[472,250]]) {
    c.fillStyle = '#35474a';
    c.fillRect(x,y-45,4,45);
    c.fillStyle = '#eed89d';
    c.fillRect(x-5,y-49,14,6);
  }
  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 8; column++) {
      const x = 225 + column*34 + (row%2)*15;
      const y = 165 + row*20 + ((column*7+row*3)%9);
      const coat = coats[(row*3+column)%coats.length];
      squareRenderer.drawVisitor(x,y,0,-1,coat);
      if (cheering) {
        c.fillStyle = coat;
        c.fillRect(x-6,y-13,2,7);
        c.fillRect(x+4,y-13,2,7);
      }
    }
  }
}

function updateMidnight() {
  const board = midnight.board;
  midnightText('midnight-next',reportOpen ? 'Read the certificate or choose Replay countdown.' :
    midnight.closed ? 'Check the public board as the square celebrates.' :
    countdownStartedAt === null ? (midnight.confettiEnabled ? 'Choose Start 12-second countdown. You can disconnect confetti first.' :
      'Choose Start 12-second countdown.') :
    midnight.source === 'manual' ? 'Use Advance board one second to reach zero with the square clock.' :
    midnight.source === 'switching' ? 'Watch for Dave’s clock or take manual control.' :
    midnight.source === 'backup' ? midnight.backupHasSignal ? midnight.confettiEnabled ? 'Watch both clocks. Disconnect confetti to protect Dave’s signal.' : 'Watch both clocks reach zero.' :
      'Disconnect confetti to restore the signal, or take manual control.' :
    'Keep Graham’s clock, switch to Dave’s, or take manual control.');
  midnightText('square-clock',String(midnight.remaining));
  const lostSignal = midnight.source === 'backup' && !midnight.backupHasSignal;
  midnightText('public-clock',board === null ? lostSignal ? 'NO SIGNAL' : 'INPUT MENU' : String(board));
  midnightElement('display-box').dataset.source = lostSignal ? 'switching' : midnight.source;
  midnightText('source-status',{
    approved: 'On screen · Graham’s clock, four seconds slow',
    switching: midnight.closed ? 'The input menu was on screen at midnight.' :
      'Dave’s input connects in ' + midnight.switchSeconds + ' s. Public countdown unavailable.',
    backup: lostSignal ? 'Dave’s clock lost power. Disconnect the confetti machine or take manual control.'
      : 'On screen · Dave’s clock, in sync with the square',
    manual: 'On screen · manual control. Use the square clock to time each step.'
  }[midnight.source]);
  midnightElement<HTMLButtonElement>('backup').disabled = countdownStartedAt === null || midnight.closed || midnight.source !== 'approved';
  midnightElement<HTMLButtonElement>('manual').disabled = countdownStartedAt === null || midnight.closed || midnight.source === 'manual';
  midnightElement<HTMLButtonElement>('confetti').disabled = !midnight.confettiEnabled || midnight.closed;
  midnightText('confetti-status',midnight.confettiEnabled
    ? midnight.confettiTested ? 'Motor test complete. Dave’s socket is overloaded.' : 'Confetti motor test with five seconds left. It shares Dave’s socket.'
    : 'Confetti cancelled. The paperwork will be released as planned.');
  midnightElement('start-midnight').hidden = countdownStartedAt !== null;
  midnightElement('backup').hidden = countdownStartedAt === null || midnight.closed || midnight.source !== 'approved';
  midnightElement('manual').hidden = countdownStartedAt === null || midnight.closed || midnight.source === 'manual';
  midnightElement('advance-board').hidden = midnight.source !== 'manual' || reportOpen;
  const lateSwitch = midnight.elapsed > (MIDNIGHT_SECONDS - INPUT_DELAY/1000)*1000;
  const warning = !midnightElement('backup').hidden && lateSwitch;
  midnightElement('switch-advice').hidden = !warning;
  midnightText('switch-advice', warning ? 'Too late to switch before midnight. The input menu will still be on screen.' : '');
  midnightElement<HTMLButtonElement>('advance-board').disabled = board === 0;
}

function finishMidnight() {
  reportOpen = true;
  updateMidnight();
  const result = midnight.result;
  if (result === 'on-time') midnightText('crowd-reaction','The square cheers. The public board shows zero.');
  midnightText('decision',result === 'on-time'
    ? 'Passed. Both clocks reached zero at midnight. ' + (midnight.confettiEnabled
      ? 'Graham credits the certificate. The confetti committee credits the confetti.'
      : 'The square celebrated without confetti. Graham has filed this as a paperless event.')
    : result === 'no-signal' ? 'The public board lost its signal. The confetti machine has passed its electrical inspection.'
    : result === 'blank' ? 'The crowd welcomed the Input Menu. Graham has filed it as an alternative countdown format.'
    : result === 'early' ? 'The board declared midnight early. Graham is checking whether the council can invoice for the extra year.'
    : 'The board was still on ' + midnight.board + '. Graham has filed an unscheduled early celebration.');
  midnightText('replay-hint',result === 'no-signal' ? 'Try disconnecting the confetti to restore Dave’s clock, or take over manually and keep the display and confetti.'
    : midnight.source === 'approved' ? 'Try switching to Dave’s clock while more than three seconds remain.'
    : midnight.source === 'manual' ? 'Try letting Graham’s clock run. It has an approved answer for every second.'
    : result === 'on-time' ? 'Try the switch with two seconds left. The council will still release its confetti.'
      : 'Try taking manual control while the input menu is still on screen.');
  midnightElement('midnight-report').hidden = false;
  midnightElement('certificate-title').focus();
}

function syncMidnight(now: number) {
  if (countdownStartedAt === null || reportOpen) return;
  const elapsed = now - countdownStartedAt;
  const wasSwitching = midnight.source === 'switching';
  midnight.advanceTo(elapsed);
  if (wasSwitching && midnight.source === 'backup' && midnight.backupHasSignal) {
    midnightText('crowd-reaction','Dave’s clock is on screen and matches the square clock.');
  }
  if (midnight.confettiTested && midnight.confettiEnabled && !confettiTestAnnounced && !midnight.closed) {
    confettiTestAnnounced = true;
    midnightText('crowd-reaction','The confetti motor passes its test. Dave’s clock has lost power.');
  }
  if (midnight.closed && !midnightAnnounced) {
    midnightAnnounced = true;
    drawSquare(true);
    midnightText('crowd-reaction',midnight.board === null ? midnight.result === 'no-signal'
      ? 'The square cheers. Confetti falls in front of NO SIGNAL. The confetti is on time.'
      : 'The square cheers. INPUT MENU receives a standing ovation.'
      : midnight.board === 0 && midnight.result === 'on-time' ? 'The square cheers. The public board shows zero.'
      : midnight.board === 0 ? 'The square cheers. The public board got there first.'
      : 'The square cheers. The board is still on ' + midnight.board + '.');
  }
  if (elapsed >= MIDNIGHT_SECONDS*1000 + REPORT_DELAY_MS) {
    finishMidnight();
    return;
  }
  updateMidnight();
  if (elapsed >= MIDNIGHT_SECONDS*1000 + MANUAL_RESPONSE_MS) midnightElement<HTMLButtonElement>('advance-board').disabled = true;
}

function midnightFrame(now: number) {
  syncMidnight(now);
  if (!reportOpen) animation = requestAnimationFrame(midnightFrame);
}

midnightElement('start-midnight').addEventListener('click',() => {
  countdownStartedAt = performance.now();
  midnightText('crowd-reaction','The crowd is watching the square clock.');
  updateMidnight();
  midnightElement('backup').focus({preventScroll:true});
  animation = requestAnimationFrame(midnightFrame);
});
midnightElement('backup').addEventListener('click',() => {
  syncMidnight(performance.now());
  midnight.selectBackup();
  if (midnight.source === 'switching') midnightText('crowd-reaction','The board is showing its input menu while Dave’s clock connects.');
  updateMidnight();
});
midnightElement('confetti').addEventListener('click',() => {
  syncMidnight(performance.now());
  midnight.disconnectConfetti();
  if (!midnight.closed) midnightText('crowd-reaction',midnight.source === 'backup' ?
    'Dave’s clock has power. The confetti committee has requested a meeting.' : 'Confetti disconnected. Dave’s socket is clear.');
  updateMidnight();
});
midnightElement('manual').addEventListener('click',() => {
  syncMidnight(performance.now());
  midnight.selectManual();
  if (midnight.source === 'manual') midnightText('crowd-reaction','The board is holding its number until you advance it.');
  updateMidnight();
  if (midnight.source === 'manual') midnightElement('advance-board').focus();
});
midnightElement('advance-board').addEventListener('click',() => {
  const now = performance.now();
  syncMidnight(now);
  if (countdownStartedAt === null || now - countdownStartedAt >= MIDNIGHT_SECONDS*1000 + MANUAL_RESPONSE_MS) return;
  midnight.advanceManual();
  if (midnight.closed && midnight.board === 0) midnightText('crowd-reaction','The square cheers. The public board shows zero.');
  else if (midnight.source === 'manual') midnightText('crowd-reaction','You advanced the board to ' + midnight.board + '.');
  updateMidnight();
});
midnightElement('replay').addEventListener('click',() => {
  cancelAnimationFrame(animation);
  midnight = new MidnightContract();
  countdownStartedAt = null;
  midnightAnnounced = confettiTestAnnounced = reportOpen = false;
  midnightElement('midnight-report').hidden = true;
  midnightText('crowd-reaction','The crowd is ready. The clocks have been introduced.');
  drawSquare(false);
  updateMidnight();
  midnightElement('start-midnight').focus();
});
drawSquare(false);
updateMidnight();
