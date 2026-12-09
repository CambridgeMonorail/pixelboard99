type VisitorPhase = 'entering'|'waiting'|'following'|'arrived';
type InstallationVisitor = {
  route: number;
  slot: number;
  phase: VisitorPhase;
  leg: number;
  position: Point;
  delay: number;
  reader?:Point;
  readingRevision?:number;
};
type InstallationWalk = {approach:Point[]; onward:Point[]; destination:string};
const INSTALLATION_WALKS: InstallationWalk[] = [
  {approach:[{x:7,y:7.36},{x:10.55,y:7.36},{x:10.7,y:6.10}],
    onward:[{x:11.54,y:6.72},{x:12.82,y:6.67}],destination:'shopfronts'},
  {approach:[{x:7,y:7.23},{x:12.48,y:7.23},{x:12.7,y:6.02}],
    onward:[{x:12.6,y:6.02},{x:12.3,y:5.45}],destination:'Parcel Hatch'},
  {approach:[{x:7,y:7.52},{x:13.63,y:7.48},{x:13.85,y:6.02}],
    onward:[{x:14.46,y:6.66},{x:14.72,y:6.16}],destination:'opening queue'},
  {approach:[{x:6.99,y:9.36},{x:7.30,y:8.64}],
    onward:[{x:7.49,y:8.90},{x:8.36,y:9.33}],destination:'delivery bay'}
];

class InstallationCrowd {
  readonly visitors: InstallationVisitor[] = INSTALLATION_WALKS.flatMap((route,index) =>
    Array.from({length:index === 1 ? 3 : 2}, (_,slot) => ({
      route:index, slot, phase:'entering', leg:1, position:{...route.approach[0]}, delay:slot*.85+index*.45
    })));
  readonly reached = INSTALLATION_WALKS.map(() => 0);
  private revisions = INSTALLATION_WALKS.map(() => 0);

  resetAudience(route:number) {
    this.revisions[route]++;
    this.reached[route] = 0;
  }

  step(seconds:number, canRead:readonly boolean[], delivery:boolean, readers:readonly (Point|undefined)[] = []) {
    for (const person of this.visitors) {
      if (person.route === 3 && !delivery) continue;
      const route = INSTALLATION_WALKS[person.route];
      if (person.delay > 0) {
        person.delay = Math.max(0,person.delay-seconds);
        continue;
      }
      if (person.phase === 'arrived') {
        person.phase = 'entering';
        person.leg = 1;
        person.position = {...route.approach[0]};
        person.delay = 1 + person.slot*.24;
        continue;
      }
      const reader = readers[person.route] ?? route.approach.at(-1)!;
      if (person.phase === 'waiting' && person.reader &&
          (reader.x !== person.reader.x || reader.y !== person.reader.y)) {
        person.phase = 'entering';
        person.leg = route.approach.length-1;
      }
      if (person.phase === 'waiting') {
        if (!canRead[person.route]) continue;
        person.phase = 'following';
        person.readingRevision = this.revisions[person.route];
        person.leg = 0;
      }
      const path = person.phase === 'entering' ? route.approach : route.onward;
      const target = person.phase === 'entering' && person.leg === path.length-1 ? reader :
        person.phase === 'entering' && readers[person.route] ? {x:reader.x-.36,y:path[person.leg].y} :
        path[person.leg];
      const x = target.x + person.slot*.21;
      const y = target.y + person.slot*.03;
      const dx = x-person.position.x;
      const dy = y-person.position.y;
      const distance = Math.hypot(dx,dy);
      const step = 1.60*seconds;
      if (distance > step) {
        person.position.x += dx/distance*step;
        person.position.y += dy/distance*step;
        continue;
      }
      person.position = {x,y};
      person.leg++;
      if (person.leg < path.length) continue;
      if (person.phase === 'entering') {
        person.phase = 'waiting';
        person.reader = reader;
        person.delay = .28 + person.slot*.2;
      } else {
        person.phase = 'arrived';
        if (person.readingRevision === this.revisions[person.route]) this.reached[person.route]++;
        person.delay = 3.5 + person.slot*.42;
      }
    }
  }
}
