const MIDNIGHT_SECONDS = 12;
const APPROVED_DELAY = 4;
const INPUT_DELAY = 3000;
const CONFETTI_TEST_AT = 7000;

type CountdownSource = 'approved'|'switching'|'backup'|'manual';

class MidnightContract {
  elapsed = 0;
  source: CountdownSource = 'approved';
  confettiEnabled = true;

  get confettiTested() { return this.elapsed >= CONFETTI_TEST_AT; }
  get backupHasSignal() { return !this.confettiEnabled || !this.confettiTested; }

  disconnectConfetti() {
    if (!this.closed) this.confettiEnabled = false;
  }
  private inputReadyAt = 0;
  private heldNumber = MIDNIGHT_SECONDS + APPROVED_DELAY;
  private manualZeroAt: number|null = null;

  get remaining() { return Math.max(0,MIDNIGHT_SECONDS - Math.floor(this.elapsed / 1000)); }
  get switchSeconds() { return this.source === 'switching' ? Math.ceil(Math.max(0,this.inputReadyAt - this.elapsed) / 1000) : 0; }
  get closed() { return this.remaining === 0; }
  get board(): number|null {
    if (this.source === 'switching' || (this.source === 'backup' && !this.backupHasSignal)) return null;
    if (this.source === 'approved') return this.remaining + APPROVED_DELAY;
    return this.source === 'manual' ? this.heldNumber : this.remaining;
  }

  advanceTo(elapsed: number) {
    this.elapsed = Math.max(this.elapsed,Math.min(elapsed,MIDNIGHT_SECONDS * 1000));
    if (this.source === 'switching' && this.elapsed >= this.inputReadyAt) this.source = 'backup';
  }

  selectBackup() {
    if (this.closed || this.source !== 'approved') return;
    this.heldNumber = this.board ?? this.heldNumber;
    this.source = 'switching';
    this.inputReadyAt = this.elapsed + INPUT_DELAY;
  }

  selectManual() {
    if (this.closed || this.source === 'manual') return;
    this.heldNumber = this.board ?? (this.source === 'backup' && this.inputReadyAt < CONFETTI_TEST_AT
      ? MIDNIGHT_SECONDS - CONFETTI_TEST_AT / 1000
      : this.heldNumber);
    this.source = 'manual';
  }

  advanceManual() {
    if (this.source !== 'manual' || !this.heldNumber) return;
    this.heldNumber--;
    if (this.heldNumber === 0) this.manualZeroAt = this.elapsed;
  }

  get result() {
    if (this.manualZeroAt !== null && this.manualZeroAt < MIDNIGHT_SECONDS * 1000) return 'early';
    if (this.board === null) return this.source === 'backup' ? 'no-signal' : 'blank';
    return this.board === 0 ? 'on-time' : 'late';
  }
}
