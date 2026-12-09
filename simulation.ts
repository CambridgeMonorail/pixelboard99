type TileKind = 'grass'|'path'|'shop'|'cabinet'|'entrance';
type DisplayKind = 'budget'|'commercial'|'wall'|'totem';
type CableKind = 'tape'|'conduit';
type ContentKind = 'ads'|'balanced'|'safety';
const contentOptions: Record<ContentKind, string> = { balanced: 'Mixed information', ads: 'Paid advertising', safety: 'Safety bulletin' };
type PlayerKind = 'stick'|'industrial';
type Point = {x:number;y:number};
type Screen = Point & {kind:DisplayKind;player:PlayerKind;content:ContentKind;fault:string;connected:boolean;glare:boolean};
type Visitor = Point & {id:number;dx:number;dy:number};

const DISPLAY_OPTIONS: Record<DisplayKind, {name:string;cost:number;watts:number}> = {
  budget: { name: '43″ consumer TV', cost: 250, watts: 110 },
  commercial: { name: '55″ high-nit panel', cost: 1200, watts: 210 },
  wall: { name: '3×3 video wall', cost: 6500, watts: 680 },
  totem: { name: 'Outdoor totem', cost: 4000, watts: 300 }
};
const PLAYER_OPTIONS: Record<PlayerKind, {name:string;cost:number}> = {
  stick: { name: 'Android stick', cost: 45 },
  industrial: { name: 'Industrial player', cost: 450 }
};
const CABLE_OPTIONS: Record<CableKind, {name:string;cost:number}> = {
  tape: { name: 'Gaffer tape', cost: 10 },
  conduit: { name: 'Under-floor conduit', cost: 60 }
};
const SCENARIO_OPTIONS: Record<string, string> = {
  romsey: 'Lower Grumbling Retail Park',
  kings: 'King’s Cross Concourse',
  legacy: 'The Legacy Estate',
  extension: 'Lower Grumbling Extension'
};
const TICKS_PER_MONTH = 100;
const MONTHS = 12;
const GAZE_RATE = 0.02;
const LEDGER_MAX = 60;
type Shop = Point & {name:string;color:string};
type Route = [Point, Point];
const shop = (x:number, y:number, name:string, color:string):Shop => ({ x, y, name, color });
const across = (y:number):Route => [{ x:0, y },{ x:15, y }];
const down = (x:number):Route => [{ x, y:0 },{ x, y:15 }];
const SCENARIO_DATA: Record<string, {
  cabinet:Point; routes:Route[]; shops:Shop[]; powerLimit:number; rent:number;
  goal:{awareness:number;revenue:number}; visitorCount:number; visitorSpeed:number;
}> = {
  romsey: {
    cabinet:{ x:8, y:8 }, routes:[across(7), across(8)],
    shops:[shop(4,5,'FURNISHINGS','#ae6950'),shop(10,5,'POST OFFICE','#a7473c'),
           shop(5,10,'BAKERY','#ca904e'),shop(11,10,'KEY CUTTING','#5d838d')],
    powerLimit:650, rent:90, goal:{ awareness:75, revenue:38 }, visitorCount:22, visitorSpeed:0.09
  },
  extension: {
    cabinet:{x:8,y:8}, routes:[across(7), across(8), across(9)],
    shops:[], powerLimit:650, rent:0, goal:{awareness:0,revenue:0}, visitorCount:0, visitorSpeed:0
  },
  kings: {
    cabinet:{ x:9, y:8 }, routes:[across(7), across(8), down(7), down(8)],
    shops:[shop(4,5,'TICKETS','#6c788c'),shop(11,5,'LEFT LUGGAGE','#718c60'),
           shop(4,10,'REFRESHMENTS','#b07745'),shop(11,10,'TIME OFFICE','#8d565a')],
    powerLimit:760, rent:170, goal:{ awareness:82, revenue:75 }, visitorCount:37, visitorSpeed:0.12
  },
  legacy: {
    cabinet:{ x:8, y:6 }, routes:[across(6), across(7), down(5), down(11)],
    shops:[shop(3,4,'UNIT 14','#80766a'),shop(12,4,'UNIT 14A','#9f694f'),
           shop(3,9,'FACILITIES','#668483'),shop(12,9,'ESTATES','#806a8e')],
    powerLimit:530, rent:135, goal:{ awareness:80, revenue:50 }, visitorCount:27, visitorSpeed:0.085
  }
};

function seededRandom(seed:number):()=>number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function cabinetReach(cabinet: Point, cables: ReadonlyMap<string, CableKind>, breaks?: ReadonlySet<string>): Set<string> {
  const visited = new Set<string>();
  const queue: Point[] = [cabinet];
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  while (queue.length > 0) {
    const cur = queue.pop()!;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= 16 || ny < 0 || ny >= 16) continue;
      const key = `${nx},${ny}`;
      if (key === `${cabinet.x},${cabinet.y}`) continue;
      if (visited.has(key) || !cables.has(key) || breaks?.has(key)) continue;
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}

function touchesNetwork(x: number, y: number, cabinet: Point, reachable: ReadonlySet<string>): boolean {
  if (x < 0 || x >= 16 || y < 0 || y >= 16) return false;
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= 16 || ny < 0 || ny >= 16) continue;
    if (nx === cabinet.x && ny === cabinet.y) return true;
    if (reachable.has(`${nx},${ny}`)) return true;
  }
  return false;
}

class Simulation {
  scenarioId:string;
  scenarioName:string;
  grid:TileKind[][];
  cabinet:Point;
  shops:Array<Point&{name:string;color:string}>;
  screens:Screen[];
  cables:Map<string,CableKind>;
  cableBreaks = new Set<string>();
  screensWithoutCableFeed = new Set<Screen>();
  visitors:Visitor[];
  engineers:number;
  cash:number;
  tick:number;
  month:number;
  awareness:number;
  uptime:number;
  monthRevenue:number;
  lastMonthRevenue:number;
  impressions:number;
  powerUsed:number;
  powerLimit:number;
  outcome:'playing'|'won'|'lost';
  goal:{awareness:number;revenue:number};
  ledger:Array<{label:string;amount:number;month:number}>;
  events:string[];
  private rng:()=>number;
  private nextVisitorId:number;
  private visitorRoutes = new Map<number, Route>();
  private outageTicks = 0;
  private commissioned:boolean;
  private scenarioData:typeof SCENARIO_DATA[string];

  readonly freeBuild: boolean;

  constructor(scenarioId:string='romsey', seed:number=42, freeBuild=false) {
    this.freeBuild = freeBuild;
    this.scenarioId = SCENARIO_DATA[scenarioId] ? scenarioId : 'romsey';
    this.scenarioName = SCENARIO_OPTIONS[this.scenarioId];
    this.rng = seededRandom(seed);
    this.nextVisitorId = 0;
    this.commissioned = false;
    this.tick = 0;
    this.month = 1;
    this.cash = 5000;
    this.awareness = 0;
    this.uptime = 100;
    this.monthRevenue = 0;
    this.lastMonthRevenue = 0;
    this.impressions = 0;
    this.engineers = 0;
    this.powerUsed = 0;
    this.outcome = 'playing';
    this.screens = [];
    this.cables = new Map();
    this.visitors = [];
    this.ledger = [];
    this.events = [];

    const data = SCENARIO_DATA[scenarioId] || SCENARIO_DATA['romsey'];
    this.scenarioData = data;
    this.cabinet = {x:data.cabinet.x, y:data.cabinet.y};
    this.shops = data.shops.map(s=>({...s}));
    this.powerLimit = data.powerLimit;
    this.goal = {...data.goal};

    this.grid = [];
    for (let y=0;y<16;y++) {
      this.grid[y] = [];
      for (let x=0;x<16;x++) this.grid[y][x] = 'grass';
    }
    for (const [from, to] of data.routes) {
      for (let y=from.y; y<=to.y; y++) for (let x=from.x; x<=to.x; x++) this.grid[y][x] = 'path';
      this.grid[from.y][from.x] = this.grid[to.y][to.x] = 'entrance';
    }
    for (const {x,y} of this.shops) {
      const corridor = data.routes.filter(([from,to]) => from.y === to.y)
        .map(([from]) => from.y).sort((a,b) => Math.abs(a-y)-Math.abs(b-y))[0];
      for (let access = Math.min(y,corridor); access < Math.max(y,corridor); access++) {
        if (this.grid[access][x] === 'grass') this.grid[access][x] = 'path';
      }
      this.grid[y][x] = 'shop';
    }
    this.grid[this.cabinet.y][this.cabinet.x] = 'cabinet';
    for (let i=0; i<data.visitorCount; i++) {
      this.visitors.push(this.spawnVisitor(true));
    }
    this.addLedger('Contract mobilisation grant', this.cash);
    this.addEvent('Control of the estate has transferred. No warranties were transferred.');
    if (this.scenarioId === 'legacy') {
      this.cables.set(this.key(8,7), 'tape');
      this.screens.push({ x:9, y:7, kind:'budget', player:'stick', content:'balanced',
        fault:'Previous contractor’s screen has been handed over in the Off position.', connected:true, glare:false });
      this.addEvent('Display listed twice in the register. Both entries were confirmed operational.');
      this.recalcNetwork();
    }
  }

  private spawnVisitor(scatter = false):Visitor {
    const routes = this.scenarioData.routes;
    const route = routes[Math.floor(this.rng()*routes.length)];
    const [origin, destination] = this.rng() < 0.5 ? route : [route[1], route[0]];
    const speed = this.scenarioData.visitorSpeed * (0.75 + this.rng() * 0.5);
    const distance = scatter ? this.rng() : 0;
    const id = this.nextVisitorId++;
    this.visitorRoutes.set(id, [origin, destination]);
    return {
      x: origin.x + (destination.x-origin.x)*distance,
      y: origin.y + (destination.y-origin.y)*distance,
      id,
      dx: Math.sign(destination.x-origin.x)*speed,
      dy: Math.sign(destination.y-origin.y)*speed
    };
  }

  private addLedger(label:string, amount:number):void {
    this.ledger.push({label, amount, month:this.month});
    if (this.ledger.length > LEDGER_MAX) this.ledger.splice(0, this.ledger.length - LEDGER_MAX);
  }

  private addEvent(msg:string):void {
    this.events.unshift(msg);
    if (this.events.length > 30) this.events.pop();
  }

  private key(x:number,y:number):string { return x+','+y; }

  private recalcNetwork():void {
    const reachable = cabinetReach(this.cabinet, this.cables, this.cableBreaks);
    const intactReach = this.cableBreaks.size ? cabinetReach(this.cabinet, this.cables) : reachable;
    this.screensWithoutCableFeed.clear();
    for (const screen of this.screens) {
      screen.connected = touchesNetwork(screen.x, screen.y, this.cabinet, reachable);
      if (!screen.connected && touchesNetwork(screen.x, screen.y, this.cabinet, intactReach)) {
        this.screensWithoutCableFeed.add(screen);
      }
    }
    if (this.screens.some(screen => screen.connected)) this.commissioned = true;
    this.recalcStats();
  }

  private recalcStats():void {
    const active = this.screens.filter(screen => screen.connected && !screen.fault);
    this.powerUsed = active.reduce((watts, screen) => watts + DISPLAY_OPTIONS[screen.kind].watts, 0);
    this.uptime = this.screens.length ? Math.round(active.length / this.screens.length * 100) : 100;
  }

  step():void {
    if (this.outcome !== 'playing') return;
    this.tick++;
    this.moveVisitors();
    this.processFaults();
    this.recalcStats();
    this.processGaze();

    const unusable = this.uptime < 50 || !this.screens.length;
    this.outageTicks = this.commissioned && unusable ? this.outageTicks + 1 : 0;
    if (!this.freeBuild && this.outageTicks >= 2*TICKS_PER_MONTH) {
      this.outcome = 'lost';
      this.addEvent('Contract suspended. The Authority has received two consecutive months of insufficient display.');
      return;
    }
    if (this.tick % TICKS_PER_MONTH === 0) {
      this.lastMonthRevenue = this.monthRevenue;
      this.cash -= this.scenarioData.rent;
      this.addLedger('Estate service charge', -this.scenarioData.rent);
      if (this.freeBuild) {
        this.month++;
        this.monthRevenue = 0;
      } else if (this.cash < 0) {
        this.outcome = 'lost';
        this.addEvent('Funds exhausted. The final invoice will be issued in the usual way.');
      } else if (this.month >= 3 && this.awareness >= this.goal.awareness
                 && this.lastMonthRevenue >= this.goal.revenue && this.uptime >= 50) {
        this.outcome = 'won';
        this.addEvent('The Authority confirms that the required amount of public attention has been recorded.');
      } else if (this.month === MONTHS) {
        this.outcome = 'lost';
        this.addEvent('The contract has ended without moving to its operational phase.');
      } else {
        this.month++;
        this.monthRevenue = 0;
      }
    }
  }

  moveVisitors():void {
    for (let i=0; i<this.visitors.length; i++) {
      const visitor = this.visitors[i];
      const [, end] = this.visitorRoutes.get(visitor.id)!;
      if (Math.abs(visitor.x-end.x)+Math.abs(visitor.y-end.y) <= Math.abs(visitor.dx)+Math.abs(visitor.dy)) {
        this.visitorRoutes.delete(visitor.id);
        this.visitors[i] = this.spawnVisitor();
      } else {
        visitor.x += visitor.dx;
        visitor.y += visitor.dy;
      }
    }
  }

  private processGaze():void {
    const activeScreens = this.screens.filter(s => s.connected && s.fault==='' && !s.glare);
    if (activeScreens.length === 0) return;

    const estimates = { budget:1, commercial:1.35, wall:2.4, totem:1.55 };
    let billable = 0;
    for (const visitor of this.visitors) {
      const nearby = activeScreens
        .map(screen => ({ screen, distance:Math.abs(visitor.x-screen.x)+Math.abs(visitor.y-screen.y) }))
        .filter(item => item.distance < 3)
        .sort((a,b) => a.distance-b.distance);
      if (!nearby.length) continue;
      const {screen, distance} = nearby[0];
      const chance = 0.42 * (1-distance/3) * estimates[screen.kind] / Math.max(1, nearby.length*0.62);
      if (this.rng() >= chance) continue;
      this.awareness = Math.min(100, this.awareness + (screen.content === 'balanced' ? 0.42 : 0.24));
      billable += screen.content === 'ads' ? 22 : screen.content === 'balanced' ? 13 : 0;
    }
    const receipts = Math.round(billable * GAZE_RATE * 100) / 100;
    this.impressions += billable;
    this.monthRevenue = Math.round((this.monthRevenue + receipts)*100)/100;
    this.cash = Math.round((this.cash + receipts)*100)/100;
    if (receipts) {
      const latest = this.ledger.at(-1);
      if (latest?.label === 'Billable views' && latest.month === this.month) {
        latest.amount = Math.round((latest.amount + receipts)*100)/100;
      } else {
        this.addLedger('Billable views', receipts);
      }
    }
  }

  private processFaults():void {
    if (this.tick === 125 || this.tick === 165) {
      const scheduled = this.scenarioId === 'romsey' && this.tick === 125
        ? 'Ribbon still attached. Display blank. Ceremony proceeds regardless.'
        : this.scenarioId === 'kings' && this.tick === 165
          ? 'Concourse display frozen at 11:59. Permit expires at 12:00.'
          : '';
      const target = this.screens.find(screen => screen.connected && !screen.fault);
      if (scheduled && target) {
        target.fault = scheduled;
        this.addEvent(scheduled);
      }
    }
    for (const [key, kind] of this.cables) {
      if (kind === 'tape' && !this.cableBreaks.has(key) && this.rng() < 0.0007) {
        this.snagCable(key);
        break;
      }
    }
    for (const screen of this.screens) {
      if (!screen.connected || screen.fault) continue;
      if (screen.glare && this.tick % TICKS_PER_MONTH >= 80) screen.glare = false;
      if (screen.kind === 'budget' && this.tick % TICKS_PER_MONTH === 60 && !screen.glare) {
        screen.glare = true;
        this.addEvent('Direct sunlight has met the relevant display specification. The display is presently unreadable.');
      }
      const chance = screen.player === 'stick' ? 0.009 : 0.001;
      if (this.rng() < chance) {
        screen.fault = 'Player awaiting authorisation to finish turning itself off.';
        this.addEvent(screen.fault);
      }
    }
    if (this.engineers && this.tick % Math.max(5, Math.floor(28 / this.engineers)) === 0 && (this.freeBuild || this.cash >= 15)) {
      const brokenCable = this.cableBreaks.values().next().value;
      if (brokenCable !== undefined) {
        this.cableBreaks.delete(brokenCable);
        this.cash -= 15;
        this.addLedger('Engineer cable repair', -15);
        this.addEvent('Engineer restored the cable. Routine cleaning is awaiting review.');
        this.recalcNetwork();
        return;
      }
      const target = this.screens.find(screen => screen.connected && screen.fault);
      if (target) {
        target.fault = '';
        this.cash -= 15;
        this.addLedger('Engineer call-out', -15);
        this.addEvent('Engineer has restored the picture. The incident remains open for reporting purposes.');
      }
    }
  }

  private screenPlacementIssue(x:number, y:number):string|null {
    if (this.outcome !== 'playing') return 'This contract is closed.';
    if (x<0||x>=16||y<0||y>=16) return 'Out of bounds.';
    const tile = this.grid[y][x];
    if (tile !== 'path' && tile !== 'grass') return 'Cannot build on ' + tile + '.';
    if (this.screens.some(s => s.x===x && s.y===y)) return 'Screen already at this position.';
    if (this.cables.has(this.key(x,y))) return 'Keep the cable access tile clear.';
    return null;
  }

  relocateScreen(screen:Screen,x:number,y:number,cost:number):string {
    if (!this.screens.includes(screen)) return 'Display not found.';
    const issue = this.screenPlacementIssue(x,y);
    if (issue) return issue;
    if (!Number.isFinite(cost) || cost < 0 || (!this.freeBuild && this.cash < cost)) return 'Move cannot be funded.';
    screen.x = x;
    screen.y = y;
    this.cash -= cost;
    this.addLedger('Relocate ' + DISPLAY_OPTIONS[screen.kind].name, -cost);
    this.recalcNetwork();
    return screen.connected ? 'The existing feed is live.' : 'The message is saved. Connect a feed to bring it back.';
  }

  build(x:number, y:number, kind:DisplayKind, player:PlayerKind):string {
    const issue = this.screenPlacementIssue(x,y);
    if (issue) return issue;
    const reserved = this.screens.reduce((sum, screen) => sum + DISPLAY_OPTIONS[screen.kind].watts, 0);
    if (!this.freeBuild && reserved + DISPLAY_OPTIONS[kind].watts > this.powerLimit) return 'Installation refused by the supply board. Reduce the installed load.';
    const dCost = DISPLAY_OPTIONS[kind].cost;
    const pCost = PLAYER_OPTIONS[player].cost;
    const total = dCost + pCost;
    if (!this.freeBuild && this.cash < total) return 'Insufficient funds. Need £' + total.toFixed(2) + '.';
    this.cash -= total;
    this.addLedger('Build ' + DISPLAY_OPTIONS[kind].name + ' + ' + PLAYER_OPTIONS[player].name, -total);
    const screen:Screen = {x, y, kind, player, content:'balanced', fault:'', connected:false, glare:false};
    this.screens.push(screen);
    this.recalcNetwork();
    return 'Built ' + DISPLAY_OPTIONS[kind].name + ' at '+(x+1)+','+(y+1)+'. '
      + (screen.connected ? 'Online.' : 'Awaiting a cable connection.') + ' Cost £'+total.toFixed(2)+'.';
  }

  cablePlacementIssue(x:number,y:number,kind:CableKind):string|null {
    if (this.outcome !== 'playing') return 'This contract is closed.';
    if (x<0||x>=16||y<0||y>=16) return 'Out of bounds.';
    const tile = this.grid[y][x];
    if (tile !== 'path' && tile !== 'grass') return 'Cannot lay cable on ' + tile + '.';
    if (this.cables.has(this.key(x,y))) return 'Tile ' + (x+1) + ',' + (y+1) + ' already has cable.';
    if (this.screens.some(screen => screen.x === x && screen.y === y)) return 'Lay the cable beside the display.';
    if (!touchesNetwork(x,y,this.cabinet,cabinetReach(this.cabinet,this.cables,this.cableBreaks))) return 'Choose a tile beside the cabinet or a connected cable.';
    const cost = CABLE_OPTIONS[kind].cost;
    if (!this.freeBuild && this.cash < cost) return 'Insufficient funds. Need £' + cost.toFixed(2) + '.';
    return null;
  }

  lay(x:number, y:number, kind:CableKind):string {
    const issue = this.cablePlacementIssue(x,y,kind);
    if (issue) return issue;
    const cost = CABLE_OPTIONS[kind].cost;
    this.cash -= cost;
    this.addLedger('Lay ' + CABLE_OPTIONS[kind].name, -cost);
    this.cables.set(this.key(x,y), kind);
    this.recalcNetwork();
    return 'Laid ' + CABLE_OPTIONS[kind].name + ' at tile '+(x+1)+','+(y+1)+'. Cost £'+cost.toFixed(2)+'.';
  }

  private snagCable(key: string): string {
    const [x,y] = key.split(',').map(Number);
    const previouslyConnected = this.screens.filter(screen => screen.connected);
    this.cableBreaks.add(key);
    this.recalcNetwork();
    const count = previouslyConnected.filter(screen => !screen.connected).length;
    const message = 'Gaffer tape snagged at tile ' + (x+1) + ',' + (y+1) + '. ' +
      (count === 1 ? 'One screen lost its feed.' : count + ' screens lost their feed.');
    this.addEvent(message + ' Cleaning recorded as complete.');
    return message;
  }

  testCableSnag(x: number,y: number): string {
    const key = this.key(x,y);
    if (!this.freeBuild || this.cables.get(key) !== 'tape' || this.cableBreaks.has(key)) {
      return 'Select intact gaffer tape to test a snag.';
    }
    return this.snagCable(key);
  }

  testScreenFault(x: number, y: number): string {
    const screen = this.screens.find(item => item.x === x && item.y === y);
    if (!this.freeBuild || !screen?.connected || screen.fault) return 'Select a working screen to test a fault.';
    screen.fault = 'Test fault. Player has paused to obtain permission to continue.';
    this.addEvent(screen.fault);
    this.recalcStats();
    return 'Test fault at tile ' + (x+1) + ',' + (y+1) + '. Repair it yourself or run the simulation with an engineer on staff.';
  }

  repair(x:number, y:number):string {
    if (this.outcome !== 'playing') return 'This contract is closed.';
    const key = this.key(x,y);
    const brokenCable = this.cableBreaks.has(key);
    const screen = this.screens.find(s => s.x===x && s.y===y);
    if (!brokenCable && !screen) return 'No screen or snagged cable at tile '+(x+1)+','+(y+1)+'.';
    if (!brokenCable && screen && !screen.fault && !screen.glare) {
      return this.screensWithoutCableFeed.has(screen) ? 'Repair the snagged cable to restore the feed.' : 'No repair needed.';
    }
    const cost = 25;
    if (!this.freeBuild && this.cash < cost) return 'Insufficient funds. Need £' + cost.toFixed(2) + '.';
    this.cash -= cost;
    if (brokenCable) {
      this.addLedger('Manual cable repair', -cost);
      this.cableBreaks.delete(key);
      this.recalcNetwork();
      return 'Repaired gaffer tape at tile '+(x+1)+','+(y+1)+'. Cost £'+cost.toFixed(2)+'.';
    }
    this.addLedger('Manual repair', -cost);
    if (screen) {
      screen.fault = '';
      screen.glare = false;
    }
    this.recalcStats();
    return 'Repaired screen at tile '+(x+1)+','+(y+1)+'. Cost £'+cost.toFixed(2)+'.';
  }

  remove(x:number, y:number):string {
    if (this.outcome !== 'playing') return 'This contract is closed.';
    const index = this.screens.findIndex(screen => screen.x===x && screen.y===y);
    const removed = index >= 0 ? this.screens.splice(index,1).length > 0 : this.cables.delete(this.key(x,y));
    if (!removed) return 'No removable equipment here.';
    this.cableBreaks.delete(this.key(x,y));
    this.recalcNetwork();
    return (index >= 0 ? 'Display' : 'Cable') + ' removed from tile ' + (x+1) + ',' + (y+1) + '.';
  }

  setContent(x:number, y:number, content:ContentKind):string {
    if (this.outcome !== 'playing') return 'This contract is closed.';
    const screen = this.screens.find(s => s.x===x && s.y===y);
    if (!screen) return 'No screen at tile '+(x+1)+','+(y+1)+'.';
    screen.content = content;
    return 'Set playlist to ' + contentOptions[content] + ' at tile '+(x+1)+','+(y+1)+'.';
  }

  hire():string {
    if (this.outcome !== 'playing') return 'This contract is closed.';
    const cost = 260;
    if (!this.freeBuild && this.cash < cost) return 'Insufficient funds. Need £' + cost.toFixed(2) + '.';
    this.cash -= cost;
    this.addLedger('Hire engineer', -cost);
    this.engineers++;
    return 'Hired engineer #' + this.engineers + '. Cost £' + cost.toFixed(2) + '.';
  }
}
