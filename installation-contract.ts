// The authored installation uses the same budget and cable graph as Sandbox.
const INSTALLATION_BUDGET = 1065;
const RELOCATION_FEE = 15;
const DELIVERY_CROSSING: Point = {x:9, y:8};
const INSTALLATION_ORDERS = [
  {name:'Entrance screen', content:'Welcome to Lower Grumbling · Shops →', playlist:'balanced', x:11, y:7},
  {name:'Parcel collection screen', content:'Parcel collection →', playlist:'safety', x:13, y:7},
  {name:'Sponsor screen', content:'Half a Kitchen · Opening offer', playlist:'ads', x:14, y:7}
] as const;

type InstallationSite = Point & {label:string; audience:number|null; note:string};
const INSTALLATION_SITES: readonly InstallationSite[][] = [
  [
    {x:11,y:7,label:'Main entrance',audience:0,note:'Shoppers pass it on the way in.'},
    {x:8,y:10,label:'West walkway',audience:0,note:'Shoppers can read it from the west approach. You can feed it without touching the crossing.'},
    {x:7,y:9,label:'Goods office',audience:null,note:'Faces the staff door. Shoppers enter on the other side.'}
  ],
  [
    {x:13,y:7,label:'Concourse',audience:1,note:'Parcel customers pass it before joining the queue.'},
    {x:13,y:10,label:'Collection walkway',audience:1,note:'Faces the parcel customers on the south walkway.'},
    {x:12,y:4,label:'Service lane',audience:null,note:'Faces the staff lane. Parcel customers cannot see it.'}
  ],
  [
    {x:14,y:7,label:'Opening queue',audience:2,note:'Opening guests face the display.'},
    {x:7,y:8,label:'Delivery gate',audience:3,note:'Drivers see the advert. Opening guests see the back of the display.'}
  ]
];
const INSTALLATION_AUDIENCES = ['Arriving shoppers','Parcel customers','Opening guests','Delivery drivers'];

class InstallationContract {
  readonly network = new Simulation('extension');
  orderIndex = 0;
  private siteChoices = [0,0,0];

  get orders() {
    return INSTALLATION_ORDERS.map((order,index) =>
      ({...order,...INSTALLATION_SITES[index][this.siteChoices[index]]}));
  }

  get deliverySponsor() { return this.orders[2].audience === 3; }

  selectSite(index:number): boolean {
    if (!this.currentOrder || !INSTALLATION_SITES[this.orderIndex][index] || this.screenAt(this.currentOrder)) return false;
    this.siteChoices[this.orderIndex] = index;
    return true;
  }

  moveIssue(orderIndex:number, siteIndex:number): string|null {
    const from = this.orders[orderIndex];
    const to = INSTALLATION_SITES[orderIndex]?.[siteIndex];
    if (!from || !to || !this.screenAt(from)) return 'Choose a mounted display and a new site.';
    if (from.x === to.x && from.y === to.y) return 'The display is already at this site.';
    if (this.network.cash - RELOCATION_FEE < this.displayReserve) {
      return 'The £15 move would spend the money reserved for unmounted displays.';
    }
    return null;
  }

  moveScreen(orderIndex:number, siteIndex:number): string {
    const issue = this.moveIssue(orderIndex,siteIndex);
    if (issue) return issue;
    const to = INSTALLATION_SITES[orderIndex][siteIndex];
    const screen = this.screenAt(this.orders[orderIndex])!;
    const result = this.network.relocateScreen(screen,to.x,to.y,RELOCATION_FEE);
    if (screen.x !== to.x || screen.y !== to.y) return result;
    this.siteChoices[orderIndex] = siteIndex;
    return 'Display moved to ' + to.label + ' for £' + RELOCATION_FEE + '. ' + result;
  }

  get matchingAudiences(): boolean[] {
    return this.orders.map((order,index) => order.audience === index);
  }

  isMount(x:number,y:number): boolean {
    return INSTALLATION_SITES.some(sites => sites.some(site => site.x === x && site.y === y));
  }

  clearance: {removed:boolean; dark:string[]; survived:string[]} | null = null;

  constructor() {
    this.network.cash = INSTALLATION_BUDGET;
  }

  get currentOrder() {
    return this.orders[this.orderIndex] ?? null;
  }

  screenAt(site: Point) {
    return this.network.screens.find(screen => screen.x === site.x && screen.y === site.y);
  }

  mountCurrentScreen(): string {
    const order = this.currentOrder;
    if (!order) return 'All three displays have been mounted.';
    return this.network.build(order.x, order.y, 'budget', 'stick');
  }

  get displayReserve(): number {
    return this.orders.filter(site => !this.screenAt(site)).length *
      (DISPLAY_OPTIONS.budget.cost + PLAYER_OPTIONS.stick.cost);
  }

  cableIssue(x:number, y:number, kind:CableKind): string|null {
    if (this.isMount(x,y)) {
      return 'Leave the display mount clear. The cable goes on the tile beside it.';
    }
    if (this.clearance && kind === 'tape' && x === DELIVERY_CROSSING.x && y === DELIVERY_CROSSING.y) {
      return 'Facilities has cleared the crossing. Use conduit or route around it.';
    }
    if (this.network.cash - CABLE_OPTIONS[kind].cost < this.displayReserve) {
      return 'That would spend the money reserved for the remaining displays.';
    }
    return this.network.cablePlacementIssue(x,y,kind);
  }

  lay(x:number, y:number, kind:CableKind): string {
    return this.cableIssue(x,y,kind) ?? this.network.lay(x,y,kind);
  }

  previewLift(x:number,y:number) {
    const key = `${x},${y}`;
    const kind = this.network.cables.get(key);
    if (!kind) return null;
    const cabinet = this.network.cabinet;
    const liveBefore = cabinetReach(cabinet,this.network.cables);
    const liveAfter = cabinetReach(cabinet,this.network.cables,new Set([key]));
    const dark = this.orders.filter(site => this.screenAt(site)?.connected &&
      !touchesNetwork(site.x,site.y,cabinet,liveAfter));
    const isolated = new Set([...liveBefore].filter(tile => tile !== key && !liveAfter.has(tile)));
    return {kind,credit:CABLE_OPTIONS[kind].cost,dark,isolated};
  }

  lift(x:number, y:number): string {
    const kind = this.network.cables.get(`${x},${y}`);
    if (!kind) return 'There is no cable to lift here.';
    this.network.remove(x,y);
    const credit = CABLE_OPTIONS[kind].cost;
    this.network.cash += credit;
    return 'Cable lifted. £' + credit + ' returned to the budget. Please wind it neatly.';
  }

  previewFeed(site:Point): Point[] | null {
    return this.feedPlan(site)?.tiles ?? null;
  }

  feedPlan(site:Point): {source:Point; tiles:Point[]} | null {
    const live = cabinetReach(this.network.cabinet,this.network.cables);
    const frontier = [[this.network.cabinet], ...Array.from(live, key => {
      const [x,y] = key.split(',').map(Number);
      return [{x,y}];
    })];
    const alreadyFed = frontier.find(([point]) => Math.abs(point.x-site.x)+Math.abs(point.y-site.y) === 1);
    if (alreadyFed) return {source:alreadyFed[0],tiles:[]};
    const visited = new Set(frontier.map(([{x,y}]) => `${x},${y}`));
    while (frontier.length) {
      const path = frontier.shift()!;
      const {x,y} = path.at(-1)!;
      for (const tile of [{x:x+1,y},{x:x-1,y},{x,y:y+1},{x,y:y-1}]) {
        if (tile.x < 8 || tile.x > 14 || tile.y < 5 || tile.y > 9 || this.isMount(tile.x,tile.y)) continue;
        if (this.clearance && tile.x === DELIVERY_CROSSING.x && tile.y === DELIVERY_CROSSING.y) continue;
        const key = `${tile.x},${tile.y}`;
        if (visited.has(key)) continue;
        visited.add(key);
        const next = [...path,tile];
        if (Math.abs(tile.x-site.x)+Math.abs(tile.y-site.y) === 1) return {source:next[0],tiles:next.slice(1)};
        frontier.push(next);
      }
    }
    return null;
  }

  canSignOff(): boolean {
    return this.orders.slice(0,this.orderIndex+1).every(site => this.screenAt(site)?.connected);
  }

  signOffCurrentOrder(): string {
    const order = this.currentOrder;
    if (!order) return 'All work orders have been signed off.';
    const screen = this.screenAt(order);
    if (!screen?.connected || !this.canSignOff()) return 'Connect this display and any signed-off displays before proceeding.';
    this.network.setContent(order.x, order.y, order.playlist);
    this.orderIndex++;
    return order.name + ' commissioned.';
  }

  clearDeliveryCrossing(): boolean {
    if (this.currentOrder || this.clearance) return false;
    const {x,y} = DELIVERY_CROSSING;
    const removed = this.network.cables.get(`${x},${y}`) === 'tape';
    if (removed) this.network.remove(x, y);
    const dark:string[] = [];
    const survived:string[] = [];
    for (const order of this.orders) {
      (this.screenAt(order)?.connected ? survived : dark).push(order.name);
    }
    this.clearance = {removed, dark, survived};
    return true;
  }

  get readyToOpen(): boolean {
    return this.clearance !== null && this.orders.every(order => {
      const screen = this.screenAt(order);
      return screen?.connected && !screen.fault && screen.content === order.playlist;
    });
  }
}

// Tiles appear in cabinet-to-screen order, so each placement extends a live run.
const CROSSING_RUN: Point[][] = [
  [{x:9,y:8},{x:10,y:8},{x:11,y:8}],
  [{x:12,y:8},{x:13,y:8}],
  [{x:14,y:8}]
];
const SHOPFRONT_RUN: Point[][] = [
  [{x:8,y:9},{x:9,y:9},{x:10,y:9},{x:11,y:9},{x:11,y:8}],
  [{x:12,y:9},{x:13,y:9},{x:13,y:8}],
  [{x:14,y:9},{x:14,y:8}]
];
const PARCEL_BRANCH: Point[] = [
  {x:8,y:7},{x:8,y:6},{x:8,y:5},{x:9,y:5},{x:10,y:5},{x:11,y:5},{x:12,y:5},{x:13,y:5},{x:13,y:6}
];
const CROSSING_BYPASS = SHOPFRONT_RUN[0].slice(0,3);

function newRouteTiles(network: Simulation, route: readonly Point[]): Point[] {
  return route.filter(({x,y}) => !network.cables.has(`${x},${y}`));
}
