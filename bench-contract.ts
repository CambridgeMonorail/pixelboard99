type Audience = 'waiting' | 'shopping';
type Notice = 'replacement' | 'original' | 'paid' | 'safety';
type ScreenPosition = 'entrance' | 'bench';
type Outcome = 'correct' | 'wrong' | 'paid' | 'pass';
type Reaction = {audience: Audience; screen: ScreenPosition; notice: Notice; outcome: Outcome};
type Programme = [Notice, Notice, Notice];
type WorkOrder = {kind:'windows'|'rodent'|'spill'; screen:ScreenPosition};
const BAKERY_MISS_LIMIT = 1;
const ARROW_SETUP_SECONDS = 5;
const PARCEL_QUEUE_LIMIT = 30;
const BOOKED_AIRTIME = [60, 155, 250];
const BOOKING_REFUND = 12;
const STARTING_FUNDS = 850;
const DISTINCTION = {queueLimit:12, cashTarget:875};
const BAKERY_COST = {interrupt:20, shared:45, install:75};
type BakeryAction = keyof typeof BAKERY_COST;

type SiteAction = 'patch'|'protect'|'clean';

const SHIFT_SECONDS = 300;
const SLOT_SECONDS = 5;
const TRIAL_SECONDS = 15;
const SECOND_SCREEN_COST = 450;
const CALLOUT_COST = 65;
const CALLOUT_SECONDS = 12;
const CONDUIT_SURCHARGE = 45;
const ASSET_NAMES: Record<ScreenPosition,string> = {entrance:'RP-01 · Entrance',bench:'RP-02 · Benches'};
const TARGET = {correct: 95, paid: 110, wrong: 34};
const NOTICES: Record<Notice, string> = {
  replacement: 'Order collection · Parcel Hatch bench →',
  original: 'Order collection · Key Cutting bench →',
  paid: 'Paid notice · Half a Kitchen',
  safety: 'Keep route clear'
};

// The two screens encounter different audiences. A paid notice near the
// benches leaves people waiting for a direction to follow the old sign.
function assessNotice(audience: Audience, notice: Notice, position: ScreenPosition): Outcome {
  if (audience === 'waiting') {
    if (notice === 'replacement') return 'correct';
    if (notice === 'original' || (notice === 'paid' && position === 'bench')) return 'wrong';
  }
  return notice === 'paid' ? 'paid' : 'pass';
}

function shiftTimeLabel(secondsLeft: number): string {
  const clamped = Math.max(0, Math.floor(secondsLeft));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}

function activeSlot(seconds: number): number {
  return Math.floor(Math.max(seconds, 0) / SLOT_SECONDS) % 3;
}

type PreviewPatron = {name:string; purpose:string; watches:number; misses:boolean; directed:boolean};

function programmePreview(notice: 'paid'|'replacement', calm = false): PreviewPatron[] {
  const showsDirections = notice === 'replacement';
  return [
    {name:'Kitchen shopper', purpose:'Shopping', watches:showsDirections ? 0 : calm ? 2 : 4, misses:false, directed:false},
    {name:'Collection customer', purpose:'Looking for the waiting seat', watches:showsDirections ? 1 : 2, misses:!showsDirections, directed:showsDirections},
    {name:'Shop worker', purpose:'Going to work', watches:0, misses:false, directed:false}
  ];
}

class BenchContract {
  programme: Programme = ['original', 'paid', 'safety'];
  benchProgramme: Programme | null = null;
  benchSignalChecked = false;
  benchCommissioned = false;
  visit: {order:WorkOrder; arrival:number; action:SiteAction} | null = null;
  millennium: 'pending'|'tested'|'declared'|null = null;
  windowsDeferred = false;
  rebooted = false;
  protectedRun = false;
  calmAdvert = false;
  bakeryResolution: BakeryAction|null = null;
  arrowReadyAt: number|null = null;
  get temporaryArrow(): boolean {
    return this.arrowReadyAt !== null && this.elapsed >= this.arrowReadyAt;
  }
  cableDowntime = 0;
  bakeryDirected = 0;
  bakeryMissed = 0;
  serviceCharges = 0;
  advertReceipts = 0;
  foregoneReceipts = 0;
  directionsUntil = 0;
  bookingChoices = new Map<number, 'advert' | 'directions'>();
  bookingRefunds = 0;

  bookingAt(second = this.elapsed): number | undefined {
    return BOOKED_AIRTIME.find(start => second >= start && second < start + SLOT_SECONDS);
  }

  get bookingPending(): boolean {
    const start = this.bookingAt();
    return start !== undefined && !this.bookingChoices.has(start);
  }

  chooseBooking(choice: 'advert' | 'directions'): boolean {
    const start = this.bookingAt();
    if (this.closed || start === undefined || !this.bookingPending) return false;
    if (choice === 'directions') {
      if (this.cash < BOOKING_REFUND || this.faultFor('entrance')) return false;
      this.cash -= BOOKING_REFUND;
      this.bookingRefunds += BOOKING_REFUND;
    }
    this.bookingChoices.set(start, choice);
    return true;
  }
  collectionQueue: number[] = [];
  parcelDepartures: {index: number; destination: 'collection'|'exit'}[] = [];
  queueDirected = 0;
  queueLeft = 0;

  interruptAdvert(): boolean {
    if (this.closed || !this.elapsed || this.bookingAt() !== undefined || this.faultFor('entrance') ||
      this.activeNotice('entrance',this.elapsed,true) !== 'paid') return false;
    this.directionsUntil = (Math.floor(this.elapsed / SLOT_SECONDS) + 1) * SLOT_SECONDS;
    return true;
  }

  placeTemporaryArrow(): boolean {
    if (this.closed || this.arrowReadyAt !== null || this.bakeryResolution === 'install' ||
      !this.orders.some(order => order.kind === 'rodent')) return false;
    this.arrowReadyAt = this.elapsed + ARROW_SETUP_SECONDS;
    return true;
  }
  visits = 0;
  lastService = '';
  elapsed = 0;
  cash = STARTING_FUNDS;
  attentionSeconds = 0;
  counts = {correct: 0, wrong: 0, paid: 0, pass: 0};
  last: Reaction[] = [];
  orders: WorkOrder[] = [];
  closed = false;

  redirectBakeryQueue(action: BakeryAction): boolean {
    const cost = BAKERY_COST[action];
    if (this.closed || this.bakeryResolution || this.cash < cost) return false;
    this.cash -= cost;
    this.bakeryResolution = action;
    return true;
  }

  buyScreen(): boolean {
    if (this.closed || this.benchProgramme || this.cash < SECOND_SCREEN_COST) return false;
    this.cash -= SECOND_SCREEN_COST;
    this.benchProgramme = ['replacement', 'safety', 'replacement'];
    return true;
  }

  checkBenchSignal(): boolean {
    if (this.closed || !this.benchProgramme || this.benchCommissioned) return false;
    this.benchSignalChecked = true;
    return true;
  }

  commissionBench(): boolean {
    if (this.closed || !this.benchSignalChecked || this.benchCommissioned) return false;
    this.benchCommissioned = true;
    return true;
  }

  faultFor(screen: ScreenPosition): WorkOrder | undefined {
    return this.orders.find(order => order.kind === 'rodent' || order.screen === screen);
  }

  dispatch(screen: ScreenPosition, action: SiteAction): boolean {
    const order = this.faultFor(screen);
    const cost = CALLOUT_COST + (action === 'protect' ? CONDUIT_SURCHARGE : 0);
    if (this.closed || this.visit || this.cash < cost || !order || order.kind === 'windows') return false;
    if ((order.kind === 'spill') !== (action === 'clean')) return false;
    this.cash -= cost;
    this.serviceCharges += cost;
    this.visits++;
    this.visit = {order, arrival:this.elapsed + CALLOUT_SECONDS, action};
    return true;
  }

  answerMillennium(test: boolean): boolean {
    if (this.closed || this.millennium !== 'pending' || (test && this.cash < 40)) return false;
    if (test) this.cash -= 40;
    this.millennium = test ? 'tested' : 'declared';
    return true;
  }

  recoverWindows(defer: boolean): boolean {
    const order = this.orders.find(ticket => ticket.kind === 'windows');
    if (!order || this.closed) return false;
    this.orders = this.orders.filter(ticket => ticket !== order);
    this.rebooted = true;
    this.windowsDeferred ||= defer;
    this.lastService = defer
      ? 'Restart complete. Further restarts will be undertaken after the public has left.'
      : 'Restart complete. A further restart has been retained on the programme of works.';
    return true;
  }

  testCustomer(): Reaction {
    const notice = this.programme[0];
    return {audience:'waiting', screen:'entrance', notice, outcome:assessNotice('waiting',notice,'entrance')};
  }

  activeNotice(position: ScreenPosition, seconds = this.elapsed, live = false): Notice {
    if (live && position === 'entrance') {
      const booking = this.bookingAt(seconds);
      if (booking !== undefined) return this.bookingChoices.get(booking) === 'directions' ? 'replacement' : 'paid';
      if (seconds < this.directionsUntil) return 'replacement';
    }
    const slots = position === 'bench' ? this.benchProgramme : this.programme;
    return slots?.[activeSlot(seconds)] ?? 'safety';
  }

  sample(second: number, live = false): Reaction[] {
    // Every observation represents a distinct visitor. The fixed pattern
    // keeps Test Programme and repeated contracts comparable.
    const lobbyAudience: Audience = second % 2 === 0 ? 'waiting' : 'shopping';
    const response = (audience: Audience, screen: ScreenPosition): Reaction => {
      const notice = this.activeNotice(screen, second, live);
      return {audience, screen, notice, outcome: assessNotice(audience, notice, screen)};
    };
    const lobby = response(lobbyAudience, 'entrance');
    const benchAudience: Audience = second % 5 === 4 ? 'shopping' : 'waiting';
    const approaching = response(benchAudience, this.benchCommissioned ? 'bench' : 'entrance');
    // Directions carry from the entrance to the benches. The advertiser
    // only pays for people who saw the screen at its installed location.
    if (!this.benchCommissioned && approaching.outcome === 'paid') approaching.outcome = 'pass';
    return [lobby, approaching];
  }

  trial(): Record<Outcome, number> {
    const counts = {correct: 0, wrong: 0, paid: 0, pass: 0};
    for (let s = 0; s < TRIAL_SECONDS; s++) {
      for (const reaction of this.sample(s)) counts[reaction.outcome]++;
    }
    return counts;
  }

  tick(): void {
    if (this.closed) return;
    if (this.visit && this.elapsed + 1 >= this.visit.arrival) {
      const {order, action} = this.visit;
      this.orders = this.orders.filter(ticket => ticket !== order);
      if (action === 'protect') this.protectedRun = true;
      if (order.kind === 'rodent') this.arrowReadyAt = null;
      this.lastService = action === 'clean'
        ? 'Panel cleaned. The advertiser has requested that the incident be counted as engagement.'
        : action === 'protect' ? 'Armoured conduit fitted. The animal has not signed the handover.'
          : 'Cable patched. The animal has been advised of the revised route.';
      this.visit = null;
    }
    if (this.elapsed === 14 && !this.millennium) this.millennium = 'pending';
    const testFoundRestart = this.millennium === 'tested';
    if (!testFoundRestart && (this.elapsed === 44 || (this.elapsed === 254 && this.rebooted && !this.windowsDeferred))) {
      this.orders.push({kind:'windows',screen:'entrance'});
    }
    if (this.elapsed === 119 || (this.elapsed === 234 && !this.protectedRun &&
        !this.orders.some(ticket => ticket.kind === 'rodent'))) {
      this.orders.push({kind:'rodent',screen:'entrance'});
    }
    const paidScreen = this.programme.includes('paid') ? 'entrance' :
      this.benchCommissioned && this.benchProgramme?.includes('paid') ? 'bench' : null;
    if (paidScreen && (this.elapsed === 189 || (this.elapsed === 274 && !this.calmAdvert &&
        !this.orders.some(ticket => ticket.kind === 'spill')))) {
      this.orders.push({kind:'spill',screen:paidScreen});
    }
    if (this.orders.some(order => order.kind === 'rodent')) {
      this.cableDowntime++;
      if (this.cableDowntime % 3 === 0) {
        const arrowInPlace = this.arrowReadyAt !== null && this.elapsed + 1 >= this.arrowReadyAt;
        if (arrowInPlace || this.bakeryResolution === 'install') this.bakeryDirected++;
        else this.bakeryMissed++;
      }
    }
    if (this.elapsed % 2 === 0) this.collectionQueue.push(this.elapsed);
    const queueScreen = this.benchCommissioned ? 'bench' : 'entrance';
    const hasDirections = !this.faultFor(queueScreen) && this.activeNotice(queueScreen,this.elapsed,true) === 'replacement';
    this.parcelDepartures = [];
    this.collectionQueue = this.collectionQueue.filter((arrival,index) => {
      if (hasDirections && index < 2) {
        this.queueDirected++;
        this.parcelDepartures.push({index,destination:'collection'});
        return false;
      }
      if (this.elapsed - arrival >= 7) {
        this.queueLeft++;
        this.parcelDepartures.push({index,destination:'exit'});
        return false;
      }
      return true;
    });

    if (this.elapsed < this.directionsUntil && !this.faultFor('entrance')) {
      const lost = this.sample(this.elapsed).filter(reaction => reaction.screen === 'entrance' && reaction.outcome === 'paid').length;
      this.foregoneReceipts += lost * (this.calmAdvert ? 1 : 2);
    }
    this.last = this.sample(this.elapsed,true).map(reaction =>
      this.faultFor(reaction.screen) ? {...reaction, outcome:'pass'} : reaction);
    for (const reaction of this.last) {
      this.counts[reaction.outcome]++;
      if (reaction.outcome === 'paid') this.attentionSeconds += this.calmAdvert ? 2 : 4;
      else if (reaction.outcome === 'correct' || reaction.outcome === 'wrong') this.attentionSeconds++;
      if (reaction.outcome === 'paid') {
        const receipt = this.calmAdvert ? 1 : 2;
        this.cash += receipt;
        this.advertReceipts += receipt;
      }
    }
    this.elapsed++;
    this.closed = this.elapsed >= SHIFT_SECONDS;
  }

  report() {
    const checks = [
      { label: 'Customers sent to the Parcel Hatch bench', value: this.counts.correct, target:TARGET.correct, limit:false, met: this.counts.correct >= TARGET.correct },
      { label: 'Paid notices seen', value: this.counts.paid, target:TARGET.paid, limit:false, met: this.counts.paid >= TARGET.paid },
      { label: 'Parcel shoppers who left without directions', value: this.queueLeft, target:PARCEL_QUEUE_LIMIT, limit:true, met: this.queueLeft <= PARCEL_QUEUE_LIMIT },
      { label: 'Customers sent to the Key Cutting bench', value: this.counts.wrong, target:TARGET.wrong, limit:true, met: this.counts.wrong <= TARGET.wrong }
    ];
    if (this.bakeryResolution) checks.push({
      label: 'Bakery customers who missed the waiting line during a cable outage',
      value:this.bakeryMissed, target:BAKERY_MISS_LIMIT, limit:true, met:this.bakeryMissed <= BAKERY_MISS_LIMIT
    });
    const passed = checks.every(check => check.met);
    return {passed, checks, distinctions:{
      service: passed && this.queueLeft <= DISTINCTION.queueLimit,
      cash: passed && this.cash >= DISTINCTION.cashTarget
    }};
  }
}
