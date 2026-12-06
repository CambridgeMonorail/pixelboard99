type Audience = 'waiting' | 'shopping';
type Notice = 'replacement' | 'original' | 'paid' | 'safety';
type ScreenPosition = 'entrance' | 'bench';
type Outcome = 'correct' | 'wrong' | 'paid' | 'pass';
type Reaction = {audience: Audience; screen: ScreenPosition; notice: Notice; outcome: Outcome};
type Programme = [Notice, Notice, Notice];
type WorkOrder = {kind:'cache'|'input'|'power'; screen:ScreenPosition};

const SHIFT_SECONDS = 300;
const SLOT_SECONDS = 5;
const TRIAL_SECONDS = 15;
const SECOND_SCREEN_COST = 450;
const CALLOUT_COST = 65;
const CALLOUT_SECONDS = 12;
const ASSET_NAMES: Record<ScreenPosition,string> = {entrance:'RP-01 · Entrance',bench:'RP-02 · Benches'};
const TARGET = {correct: 95, paid: 110, wrong: 34};
const NOTICES: Record<Notice, string> = {
  replacement: 'Replacement bench →',
  original: 'Original bench →',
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

class BenchContract {
  programme: Programme = ['paid', 'original', 'safety'];
  benchProgramme: Programme | null = null;
  benchSignalChecked = false;
  benchCommissioned = false;
  visit: {screen:ScreenPosition; arrival:number} | null = null;
  visits = 0;
  lastService = '';
  elapsed = 0;
  cash = 850;
  counts = {correct: 0, wrong: 0, paid: 0, pass: 0};
  last: Reaction[] = [];
  orders: WorkOrder[] = [];
  closed = false;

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

  dispatch(screen: ScreenPosition): boolean {
    if (this.closed || this.visit || this.cash < CALLOUT_COST ||
        !this.orders.some(item => item.screen === screen && item.kind !== 'cache')) return false;
    this.cash -= CALLOUT_COST;
    this.visits++;
    this.visit = {screen, arrival:this.elapsed + CALLOUT_SECONDS};
    return true;
  }

  activeNotice(position: ScreenPosition, seconds = this.elapsed): Notice {
    const slots = position === 'bench' ? this.benchProgramme : this.programme;
    return slots?.[Math.floor(seconds / SLOT_SECONDS) % 3] ?? 'safety';
  }

  sample(second: number): Reaction[] {
    // Every observation represents a distinct visitor. The fixed pattern
    // keeps Test Programme and repeated contracts comparable.
    const lobbyAudience: Audience = second % 2 === 0 ? 'waiting' : 'shopping';
    const response = (audience: Audience, screen: ScreenPosition): Reaction => {
      const notice = this.activeNotice(screen, second);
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

  refresh(screen: ScreenPosition): boolean {
    if (this.closed) return false;
    const index = this.orders.findIndex(order => order.screen === screen && order.kind === 'cache');
    if (index < 0) return false;
    this.orders.splice(index,1);
    this.lastService = ASSET_NAMES[screen] + ' · Obsolete programme withdrawn. Its approval remains on file.';
    return true;
  }

  tick(): void {
    if (this.closed) return;
    if (this.visit && this.elapsed + 1 >= this.visit.arrival) {
      const {screen} = this.visit;
      const power = this.orders.some(order => order.screen === screen && order.kind === 'power');
      this.orders = this.orders.filter(order => order.screen !== screen || order.kind === 'cache');
      this.lastService = ASSET_NAMES[screen] + (power
        ? ' · Power restored. The socket has been removed from the list of things to turn off.'
        : ' · Signage input restored. The ribbon input has been left available.');
      this.visit = null;
    }
    if (this.elapsed === 44) this.orders.push({kind:'cache',screen:'entrance'});
    if (this.elapsed === 144) this.orders.push({kind:'input',screen:this.benchCommissioned ? 'bench' : 'entrance'});
    if (this.elapsed === 224) this.orders.push({kind:'power',screen:'entrance'});
    this.last = this.sample(this.elapsed).map(reaction => {
      const order = this.orders.find(item => item.screen === reaction.screen);
      if (!order) return reaction;
      if (order.kind !== 'cache') return {...reaction, outcome:'pass'};
      return {...reaction, notice:'original', outcome:assessNotice(reaction.audience,'original',reaction.screen)};
    });
    for (const reaction of this.last) {
      this.counts[reaction.outcome]++;
      if (reaction.outcome === 'paid') this.cash += 2;
    }
    this.elapsed++;
    this.closed = this.elapsed >= SHIFT_SECONDS;
  }

  report() {
    const checks = [
      { label: 'People directed to the replacement bench', value: this.counts.correct, target:TARGET.correct, limit:false, met: this.counts.correct >= TARGET.correct },
      { label: 'Paid notices seen', value: this.counts.paid, target:TARGET.paid, limit:false, met: this.counts.paid >= TARGET.paid },
      { label: 'People sent to the original bench', value: this.counts.wrong, target:TARGET.wrong, limit:true, met: this.counts.wrong <= TARGET.wrong }
    ];
    return {passed: checks.every(check => check.met), checks};
  }
}
