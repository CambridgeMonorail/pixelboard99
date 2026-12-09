// The authored installation uses the same budget and cable graph as Sandbox.
const INSTALLATION_BUDGET = 1065;
const DELIVERY_CROSSING: Point = {x:9, y:8};
const INSTALLATION_ORDERS = [
  {name:'Entrance screen', content:'Welcome to Lower Grumbling', playlist:'balanced', x:11, y:7},
  {name:'Parcel collection screen', content:'Parcel collection →', playlist:'safety', x:13, y:7},
  {name:'Sponsor screen', content:'Half a Kitchen · Opening offer', playlist:'ads', x:14, y:7}
] as const;

const SPONSOR_SITES = {
  opening:{x:14,y:7,label:'Opening queue', audience:'Opening guests'},
  delivery:{x:7,y:8,label:'Delivery gate', audience:'Delivery drivers'}
} as const;
type SponsorSite = keyof typeof SPONSOR_SITES;

class InstallationContract {
  readonly network = new Simulation('extension');
  orderIndex = 0;
  sponsorSite: SponsorSite = 'opening';

  get orders() {
    return INSTALLATION_ORDERS.map((order,index) =>
      index === 2 ? {...order,...SPONSOR_SITES[this.sponsorSite]} : order);
  }

  chooseSponsorSite(site:SponsorSite): boolean {
    if (this.orderIndex !== 2 || this.screenAt(this.orders[2])) return false;
    this.sponsorSite = site;
    return true;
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

  lay(x:number, y:number, kind:CableKind): string {
    if (this.clearance && kind === 'tape' && x === DELIVERY_CROSSING.x && y === DELIVERY_CROSSING.y) {
      return 'Facilities has cleared the crossing. Use conduit or route around it.';
    }
    return this.network.lay(x, y, kind);
  }

  signOffCurrentOrder(): string {
    const order = this.currentOrder;
    if (!order) return 'All work orders have been signed off.';
    const screen = this.screenAt(order);
    if (!screen?.connected) return 'Connect the screen to the cabinet before signing off.';
    this.network.setContent(order.x, order.y, order.playlist);
    this.orderIndex++;
    if (!this.currentOrder) this.clearDeliveryCrossing();
    return order.name + ' commissioned.';
  }

  private clearDeliveryCrossing() {
    const {x,y} = DELIVERY_CROSSING;
    const removed = this.network.cables.get(`${x},${y}`) === 'tape';
    if (removed) this.network.remove(x, y);
    const dark:string[] = [];
    const survived:string[] = [];
    for (const order of this.orders) {
      (this.screenAt(order)?.connected ? survived : dark).push(order.name);
    }
    this.clearance = {removed, dark, survived};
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
