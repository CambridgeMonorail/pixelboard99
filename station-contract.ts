type StationBoard = 'entrance' | 'concourse';
const STATION_DURATION = 28;
const STATION_AD_END = 12;
const STATION_REFUND = 20;
const JUNCTION_COST = 30;
const JUNCTION_SETUP = 4;
const STATION_TARGET = 9;
const STATION_ARRIVALS: readonly [number, StationBoard][] = [
  [2,'entrance'], [4,'entrance'], [6,'concourse'], [8,'concourse'],
  [10,'concourse'], [13,'entrance'], [14,'concourse'], [16,'entrance'],
  [18,'concourse'], [20,'entrance'], [23,'concourse'], [25,'entrance']
];

class StationContract {
  elapsed = 0;
  cash = 60;
  directed = 0;
  missed = 0;
  refunded = 0;
  entranceUpdated = false;
  concourseUpdated = false;
  junctionReadyAt: number | null = null;
  last: {board:StationBoard; platform:1|2}|null = null;

  get closed() { return this.elapsed >= STATION_DURATION; }
  get advertOn() { return !this.concourseUpdated && this.elapsed < STATION_AD_END; }
  get junctionOn() { return this.junctionReadyAt !== null && this.elapsed >= this.junctionReadyAt; }

  publish(board: StationBoard): boolean {
    if (this.closed || (board === 'entrance' ? this.entranceUpdated : this.concourseUpdated)) return false;
    if (board === 'entrance') {
      this.entranceUpdated = true;
    } else {
      if (this.advertOn) {
        if (this.cash < STATION_REFUND) return false;
        this.refunded = STATION_REFUND;
        this.cash -= STATION_REFUND;
      }
      this.concourseUpdated = true;
    }
    return true;
  }

  hireJunction(): boolean {
    if (this.closed || this.junctionReadyAt !== null || this.cash < JUNCTION_COST) return false;
    this.cash -= JUNCTION_COST;
    this.junctionReadyAt = this.elapsed + JUNCTION_SETUP;
    return true;
  }

  tick() {
    if (this.closed) return;
    this.elapsed++;
    this.last = null;
    const arrival = STATION_ARRIVALS.find(([second]) => second === this.elapsed);
    if (!arrival) return;
    const [,board] = arrival;
    const corrected = board === 'entrance' ? this.entranceUpdated : this.concourseUpdated;
    const platform = corrected || this.junctionOn ? 2 : 1;
    this.last = {board,platform};
    if (platform === 2) this.directed++;
    else this.missed++;
  }
}
