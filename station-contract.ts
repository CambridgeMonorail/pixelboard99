type StationBoard = 'entrance' | 'concourse';
type Platform = 1|2;
type StationPassenger = {
  board:StationBoard; platform:Platform; entered:number; reached:boolean; place:number;
  holding?: number;
  releasedFrom?: number;
  crossing?: {started:number; place:number};
};
const STATION_WALK_SECONDS = 3;
const RECALL_SECONDS = 4;
const RECALL_GROUP = 2;
type Departure = {
  train:string; platform:Platform; advertSeconds:number; refund:number;
  arrivals:readonly [number, StationBoard][];
};
const STATION_DURATION = 28;
const JUNCTION_COST = 30;
const JUNCTION_SETUP = 4;
const STATION_TARGET = 9;
const DEPARTURES:readonly Departure[] = [
  {train:'14:20',platform:2,advertSeconds:12,refund:20,arrivals:[
    [2,'entrance'],[4,'entrance'],[6,'concourse'],[8,'concourse'],
    [10,'concourse'],[13,'entrance'],[14,'concourse'],[16,'entrance'],
    [18,'concourse'],[20,'entrance'],[23,'concourse'],[25,'entrance']
  ]},
  {train:'14:28',platform:1,advertSeconds:24,refund:45,arrivals:[
    [2,'concourse'],[4,'concourse'],[6,'concourse'],[8,'concourse'],
    [10,'entrance'],[13,'concourse'],[14,'entrance'],[16,'concourse'],
    [18,'entrance'],[20,'concourse'],[23,'entrance'],[25,'concourse']
  ]}
];

class StationContract {
  round = 0;
  elapsed = 0;
  cash = 60;
  directed = 0;
  missed = 0;
  refunded = 0;
  rescued = 0;
  outcomes: {directed:number; missed:number; refunded:number; rescued:number; crossing:number; held?:number; lateRelease?:number}[] = [];
  boards: Record<StationBoard,Platform> = {entrance:1,concourse:1};
  advertInterrupted = false;
  junction: {platform:Platform; readyAt:number; on:boolean}|null = null;
  holdingEntrance = false;
  lastRelease = 0;
  passengers: StationPassenger[] = [];
  last: StationPassenger|null = null;

  get departure() { return DEPARTURES[this.round]; }
  get closed() { return this.elapsed >= STATION_DURATION; }
  get final() { return this.closed && this.round === DEPARTURES.length-1; }
  get advertOn() { return !this.advertInterrupted && this.elapsed < this.departure.advertSeconds; }
  get junctionOn() { return !!this.junction?.on && this.elapsed >= this.junction.readyAt; }

  get holdingCount() { return this.passengers.filter(passenger => passenger.holding !== undefined).length; }

  holdEntrance(): boolean {
    if (this.closed || this.holdingEntrance) return false;
    this.holdingEntrance = true;
    this.lastRelease = 0;
    return true;
  }

  get crossingCount() { return this.passengers.filter(passenger => passenger.crossing).length; }
  get wrongQueue() { return this.missed - this.crossingCount; }

  get recallEstimate() {
    return this.wrongQueue ? RECALL_SECONDS + Math.floor((this.wrongQueue-1)/RECALL_GROUP) : 0;
  }

  get recallCanMakeIt() {
    const extraSeconds = STATION_DURATION - this.elapsed - RECALL_SECONDS;
    return Math.min(this.wrongQueue,Math.max(0,extraSeconds+1)*RECALL_GROUP);
  }

  recallQueue(): boolean {
    if (this.closed || !this.wrongQueue) return false;
    if (this.advertOn && !this.publish('concourse')) return false;
    const waiting = this.passengers.filter(passenger =>
      passenger.reached && passenger.platform !== this.departure.platform && !passenger.crossing);
    let place = this.passengers.length - waiting.length;
    waiting.forEach((passenger,index) => {
      passenger.crossing = {started:this.elapsed+Math.floor(index/RECALL_GROUP),place:place++};
    });
    return true;
  }

  publish(board: StationBoard): boolean {
    if (this.closed || (this.boards[board] === this.departure.platform && (board === 'entrance' ? !this.holdingEntrance : !this.advertOn))) return false;
    if (board === 'concourse' && this.advertOn) {
      if (this.cash < this.departure.refund) return false;
      this.refunded += this.departure.refund;
      this.cash -= this.departure.refund;
      this.advertInterrupted = true;
    }
    this.boards[board] = this.departure.platform;
    if (board === 'entrance') {
      this.holdingEntrance = false;
      this.lastRelease = this.holdingCount;
      for (const passenger of this.passengers) {
        if (passenger.holding === undefined) continue;
        passenger.releasedFrom = passenger.holding;
        passenger.holding = undefined;
        passenger.entered = this.elapsed;
        passenger.platform = this.departure.platform;
      }
    }
    return true;
  }

  hireJunction(): boolean {
    if (this.closed || this.junction || this.cash < JUNCTION_COST) return false;
    this.cash -= JUNCTION_COST;
    this.junction = {platform:this.departure.platform,readyAt:this.elapsed+JUNCTION_SETUP,on:true};
    return true;
  }

  updateJunction(): boolean {
    if (this.closed || !this.junction) return false;
    this.junction.platform = this.departure.platform;
    this.junction.on = true;
    return true;
  }

  switchOffJunction(): boolean {
    if (this.closed || !this.junction?.on) return false;
    this.junction.on = false;
    return true;
  }

  nextDeparture(): boolean {
    if (!this.closed || this.final) return false;
    this.round++;
    this.elapsed = this.directed = this.missed = this.rescued = 0;
    this.last = null;
    this.passengers = [];
    this.holdingEntrance = false;
    this.lastRelease = 0;
    this.advertInterrupted = false;
    if (this.junction) this.junction.readyAt = 0;
    return true;
  }

  tick() {
    if (this.closed) return;
    this.elapsed++;
    this.last = null;
    const arrival = this.departure.arrivals.find(([second]) => second === this.elapsed);
    if (arrival) {
      const [,board] = arrival;
      const initial = board === 'concourse' && this.advertOn ?
        (this.departure.platform === 1 ? 2 : 1) : this.boards[board];
      this.passengers.push({board,platform:initial,entered:this.elapsed,reached:false,place:0,
        holding: board === 'entrance' && this.holdingEntrance ? this.holdingCount : undefined});
    }
    for (const passenger of this.passengers) {
      if (passenger.crossing && this.elapsed >= passenger.crossing.started + RECALL_SECONDS) {
        passenger.platform = this.departure.platform;
        passenger.place = passenger.crossing.place;
        passenger.crossing = undefined;
        this.directed++;
        this.missed--;
        this.rescued++;
      }
      if (passenger.reached || passenger.holding !== undefined) continue;
      const walking = this.elapsed - passenger.entered;
      if (walking === 1) {
        if (this.junctionOn && this.junction) passenger.platform = this.junction.platform;
        passenger.place = this.passengers.filter(other =>
          other !== passenger && other.holding === undefined && (other.entered < passenger.entered ||
            (other.entered === passenger.entered && (other.releasedFrom ?? -1) < (passenger.releasedFrom ?? -1))) && other.platform === passenger.platform).length;
      }
      if (walking < STATION_WALK_SECONDS) continue;
      passenger.reached = true;
      this.last = passenger;
      if (passenger.platform === this.departure.platform) this.directed++;
      else this.missed++;
    }
    if (this.closed) {
      const held = this.holdingCount;
      const lateRelease = this.passengers.filter(passenger => passenger.releasedFrom !== undefined && !passenger.reached).length;
      this.outcomes.push({directed:this.directed,missed:this.missed+held+lateRelease,
        refunded:this.advertInterrupted ? this.departure.refund : 0,rescued:this.rescued,crossing:this.crossingCount,
        ...(held ? {held} : {}), ...(lateRelease ? {lateRelease} : {})});
    }
  }
}
