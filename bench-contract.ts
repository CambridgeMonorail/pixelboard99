type Audience = 'waiting' | 'shopping';
type Notice = 'replacement' | 'original' | 'paid' | 'safety';
type ScreenPosition = 'entrance' | 'bench';
type Outcome = 'correct' | 'wrong' | 'paid' | 'pass';
type Reaction = {audience: Audience; screen: ScreenPosition; notice: Notice; outcome: Outcome};
type Programme = [Notice, Notice, Notice];
type WorkOrder = {kind:'cache'|'input'; screen:ScreenPosition};

const SHIFT_SECONDS = 300;
const SLOT_SECONDS = 5;
const TRIAL_SECONDS = 15;
const SECOND_SCREEN_COST = 450;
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
    const approaching = response(benchAudience, this.benchProgramme ? 'bench' : 'entrance');
    // Directions carry from the entrance to the benches. The advertiser
    // only pays for people who saw the screen at its installed location.
    if (!this.benchProgramme && approaching.outcome === 'paid') approaching.outcome = 'pass';
    return [lobby, approaching];
  }

  trial(): Record<Outcome, number> {
    const counts = {correct: 0, wrong: 0, paid: 0, pass: 0};
    for (let s = 0; s < TRIAL_SECONDS; s++) {
      for (const reaction of this.sample(s)) counts[reaction.outcome]++;
    }
    return counts;
  }

  resolve(action: 'refresh'|'input'|'restart'): boolean {
    const order = this.orders[0];
    if (!order || this.closed) return false;
    if (action !== (order.kind === 'cache' ? 'refresh' : 'input')) return false;
    this.orders.shift();
    return true;
  }

  tick(): void {
    if (this.closed) return;
    if (this.elapsed === 44) this.orders.push({kind:'cache',screen:'entrance'});
    if (this.elapsed === 144) this.orders.push({kind:'input',screen:this.benchProgramme ? 'bench' : 'entrance'});
    this.last = this.sample(this.elapsed).map(reaction => {
      const order = this.orders.find(item => item.screen === reaction.screen);
      if (!order) return reaction;
      if (order.kind === 'input') return {...reaction, outcome:'pass'};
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
