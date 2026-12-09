type InstallationRoute = {name:string; detail:string; tiles:Point[]};

const install = new InstallationContract();
const installElement = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const plan = installElement<HTMLCanvasElement>('plan');
const ink = plan.getContext('2d')!;
const money = (amount:number) => '£' + amount;
const mountCost = DISPLAY_OPTIONS.budget.cost + PLAYER_OPTIONS.stick.cost;
const tileKey = ({x,y}:Point) => `${x},${y}`;
const planPoint = ({x,y}:Point):[number,number] => [213 + (x-8)*54 - (y-7)*37, 116 + (x-8)*19 + (y-7)*24];
let cableTool: CableKind|'lift' = 'tape';
let preview:InstallationRoute | undefined;
let opened = false;
let clearanceInProgress = false;
let facilitiesProgress = 0;
const reduceInstallationMotion = matchMedia('(prefers-reduced-motion: reduce)');
const crowd = new InstallationCrowd();
const coats = ['#e1a66f','#75a9b2','#c3aadd','#89b275'];
const audiences = ['Arriving shoppers','People in the parcel queue','Opening guests'];
const outageReactions = [
  'Anyone still approaching stops here. The welcome has been withdrawn.',
  'The parcel queue stays put. Nobody has been told to leave.',
  'New arrivals wait. Half a Kitchen has lost the other half.'
];
const deliveryReaction = 'The drivers look back at their delivery notes. Both sides are still available.';



function routeOptions(): InstallationRoute[] {
  const order = install.orderIndex;
  if (order === 0) return [
    {name:'Temporary crossing', detail:'Shorter and cheaper. Facilities will lift this cable before opening.', tiles:CROSSING_RUN[0]},
    {name:'Shopfront route', detail:'Runs around the delivery crossing and stays in place.', tiles:SHOPFRONT_RUN[0]}
  ];
  if (order === 2 && install.sponsorSite === 'delivery') return [];
  if (order === 1 || order === 2) {
    const crossing = install.network.cables.has(tileKey(DELIVERY_CROSSING));
    const mainTiles = crossing ? CROSSING_RUN : SHOPFRONT_RUN;
    const shared = {name:'Extend the ' + (crossing ? 'crossing run' : 'shopfront run'),
      detail: crossing ? 'Shares the first screen’s feed. Clearance can take both down.' : 'Shares the first screen’s feed and avoids clearance.',
      tiles: order === 2 ? [...mainTiles[1], ...mainTiles[2]] : mainTiles[1]};
    return order === 1 ? [shared, {name:'Give parcels a separate feed', detail:'Runs behind the units. The parcel display can stay online if the entrance goes dark.', tiles:PARCEL_BRANCH}] : [shared];
  }
  return install.readyToOpen ? [] : [{name:'Bypass the crossing', detail:'Reconnects the isolated run from the shopfront side.', tiles:CROSSING_BYPASS}];
}

function drawInstallationPerson(x:number,y:number,coat:string,lookingAside = false,stride = 0) {
  ink.fillStyle = '#122324';
  ink.fillRect(x-5,y+9,12,3);
  ink.fillStyle = '#cba17d';
  ink.fillRect(x+(lookingAside ? 2 : 0),y-10,6,6);
  ink.fillStyle = coat;
  ink.fillRect(x-2,y-4,10,10);
  ink.fillStyle = '#283236';
  ink.fillRect(x-2,y+6+stride,4,5);
  ink.fillRect(x+4,y+6-stride,4,5);
}

function readableDisplays(): boolean[] {
  const live = install.orders.map((site,index) =>
    index < install.orderIndex && Boolean(install.screenAt(site)?.connected));
  return [live[0],live[1],install.sponsorSite === 'opening' && live[2],
    install.sponsorSite === 'delivery' && live[2]];
}

function drawVisitors() {
  const reduced = reduceInstallationMotion.matches;
  for (const person of crowd.visitors) {
    if (person.route === 3 && install.sponsorSite !== 'delivery') continue;
    if (person.phase === 'entering' && person.delay > 0) continue;
    const route = INSTALLATION_WALKS[person.route];
    const moving = person.phase === 'entering' || person.phase === 'following';
    const waypoints = person.phase === 'entering' ? route.approach : route.onward;
    const point = reduced && moving ? waypoints[Math.max(0,person.leg-1)] : person.position;
    const [x,y] = planPoint(point);
    const stride = moving && !reduced ? Math.round(Math.sin(performance.now()/70+person.slot)*2) : 0;
    drawInstallationPerson(Math.round(x),Math.round(y)-8,coats[person.route],person.phase === 'waiting',stride);
    if (person.phase === 'waiting' || person.phase === 'following') {
      ink.fillStyle = person.phase === 'waiting' ? '#f3d1a4' : '#c7f3bb';
      ink.font = 'bold 11px Tahoma, sans-serif';
      ink.textAlign = 'center';
      ink.fillText(person.phase === 'waiting' ? '…' : '›',x+6,y-21);
    }
  }
}

function updateAudienceTraffic() {
  const readable = readableDisplays();
  const rows = document.querySelectorAll<HTMLElement>('[data-traffic]');
  for (const row of rows) {
    const index = Number(row.dataset.traffic);
    const atGate = index === 2 && install.sponsorSite === 'delivery';
    const route = atGate ? 3 : index;
    const group = crowd.visitors.filter(person => person.route === route);
    const waiting = group.filter(person => person.phase === 'waiting').length;
    const following = group.filter(person => person.phase === 'following').length;
    const reached = crowd.reached[route];
    const parts = [waiting ? waiting + (readable[route] ? ' reading the sign' : ' waiting for a message') : '',
      following ? following + ' following the sign' : '',
      reached ? reached + ' reached the ' + INSTALLATION_WALKS[route].destination : ''].filter(Boolean);
    const openingWaiting = atGate && crowd.visitors.filter(person => person.route === 2 && person.phase === 'waiting').length;
    if (openingWaiting) parts.push(openingWaiting + ' opening guests still waiting');
    const message = parts.join(' · ') || 'Arrivals on their way';
    if (row.textContent !== message) row.textContent = message;
  }
}

function drawFacilities(x:number,y:number) {
  if (!clearanceInProgress) return;
  const entering = Math.min(1,facilitiesProgress/.27);
  const leaving = Math.max(0,(facilitiesProgress-.72)/.28);
  const vanX = x-58 - (1-entering)*155 + leaving*245;
  const vanY = y-17 + (vanX-x)*.22;
  ink.fillStyle = '#10221c';
  ink.fillRect(vanX-28,vanY+6,60,13);
  ink.fillStyle = '#d7d6b4';
  ink.fillRect(vanX-28,vanY-14,55,25);
  ink.fillStyle = '#627b78';
  ink.fillRect(vanX+17,vanY-11,10,14);
  ink.fillStyle = '#bc7f40';
  ink.fillRect(vanX-27,vanY+4,53,4);
  ink.fillStyle = '#24332c';
  ink.font = 'bold 7px Tahoma, sans-serif';
  ink.textAlign = 'center';
  ink.fillText('FACILITIES',vanX-5,vanY);
  if (facilitiesProgress >= .27 && facilitiesProgress < .72) {
    const walk = Math.max(0,1-Math.abs(facilitiesProgress-.49)/.22);
    const workerX = x-37 + walk*37;
    drawInstallationPerson(workerX,y+9,'#ffbd61');
    if (install.clearance?.removed) {
      ink.strokeStyle = '#ffd47e';
      ink.lineWidth = 2;
      ink.strokeRect(workerX+9,y+5,8,7);
      ink.strokeRect(workerX+11,y+7,4,3);
    }
  }
}

function planFace(points:readonly [number,number][], colour:string) {
  ink.fillStyle = colour;
  ink.beginPath();
  points.forEach(([x,y],index) => index ? ink.lineTo(x,y) : ink.moveTo(x,y));
  ink.closePath();
  ink.fill();
}

function footprint(x:number,y:number,width:number,depth:number):[number,number][] {
  return [{x,y},{x:x+width,y},{x:x+width,y:y+depth},{x,y:y+depth}].map(planPoint);
}

function drawUnit(x:number,y:number,name:string,roof:string) {
  const ground = footprint(x,y,1.2,.83);
  const ridge = ground.map(([px,py]):[number,number] => [px,py-25]);
  planFace([ground[3],ground[2],ridge[2],ridge[3]],'#9f9b81');
  planFace([ground[1],ground[2],ridge[2],ridge[1]],'#747a66');
  planFace(ridge,roof);
  const [px,py] = ridge[3];
  ink.fillStyle = '#23382d';
  ink.fillRect(px+7,py+3,42,12);
  ink.fillStyle = '#f3e0ac';
  ink.font = 'bold 7px Tahoma, sans-serif';
  ink.textAlign = 'center';
  ink.fillText(name,px+28,py+12);
}

function drawPlan() {
  ink.fillStyle = '#1c322b';
  ink.fillRect(0,0,plan.width,plan.height);
  planFace(footprint(6.8,4.35,8.35,6.3),'#42624a');
  planFace(footprint(7,4.55,8,1.3),'#5d6858');
  planFace(footprint(7,5.85,8,1.18),'#76836b');
  planFace(footprint(7,7.03,8,1.9),'#b5a98a');
  planFace(footprint(7,7.65,8,0.76),'#5d6357');
  planFace(footprint(7,8.93,8,1.39),'#8c9c77');
  for (let x = 7; x < 15; x++) {
    planFace(footprint(x+.08,7.11,.82,.44),'#c3b393');
    planFace(footprint(x+.08,8.44,.82,.42),'#c3b393');
    planFace(footprint(x+.08,9.05,.83,.55),'#a5a786');
  }
  planFace(footprint(8.58,7.64,.84,.78),'#8b795b');
  for (let offset = 0; offset < 4; offset++) {
    planFace(footprint(8.67 + offset*.18,7.71,.075,.65),'#d4ba81');
  }
  drawUnit(11.7,4.45,'PARCELS','#77654b');
  drawUnit(13.36,4.45,'UNIT 4½','#825f4c');
  drawUnit(12.6,9.76,'ESTATES','#65716b');
  const [crossX,crossY] = planPoint(DELIVERY_CROSSING);
  const label = (value:string,x:number,y:number,colour='#f7e9c2', size=16) => {
    ink.fillStyle = colour;
    ink.font = `bold ${size}px Tahoma, sans-serif`;
    ink.textAlign = 'center';
    ink.fillText(value,x,y);
  };
  label('SERVICE LANE',336,33,'#f7e9c2',13);
  label('DELIVERY CROSSING',crossX-4,crossY+42,'#fff0c4',11);
  label('SHOPFRONT WALKWAY',419,324,'#f7e9c2',13);

  const cables = new Map(install.network.cables);
  const planned = new Set(newRouteTiles(install.network,preview?.tiles ?? []).map(tileKey));
  for (const key of planned) cables.set(key,'tape');
  const reachable = cabinetReach(install.network.cabinet,install.network.cables);
  const cabinet = tileKey(install.network.cabinet);
  const segments = new Set<string>();
  for (const key of cables.keys()) {
    const [x,y] = key.split(',').map(Number);
    const [px,py] = planPoint({x,y});
    for (const neighbour of [{x:x-1,y},{x:x+1,y},{x,y:y-1},{x,y:y+1}]) {
      const other = tileKey(neighbour);
      if (other !== cabinet && !cables.has(other)) continue;
      const segment = [key,other].sort().join('|');
      if (segments.has(segment)) continue;
      segments.add(segment);
      const ghost = planned.has(key) || planned.has(other);
      ink.strokeStyle = ghost ? '#bcf1f0' : !reachable.has(key) ? '#ef9b88' :
        cables.get(key) === 'conduit' || cables.get(other) === 'conduit' ? '#a4e8bc' : '#ffd47e';
      ink.lineWidth = ghost ? 4 : 6;
      ink.setLineDash(ghost ? [7,6] : []);
      ink.beginPath();
      ink.moveTo(px,py);
      ink.lineTo(...planPoint(neighbour));
      ink.stroke();
    }
  }
  ink.setLineDash([]);
  const [cx,cy] = planPoint(install.network.cabinet);
  ink.fillStyle = '#a1cb8b';
  ink.fillRect(cx-11,cy-20,22,24);
  ink.fillStyle = '#6c946e';
  ink.fillRect(cx+7,cy-18,6,24);
  ink.fillStyle = '#e3e8aa';
  ink.fillRect(cx-7,cy-16,3,3);
  label('CABINET',cx-25,cy-27,'#eff5d9',11);
  if (install.clearance?.removed) {
    label('×',crossX,crossY+8,'#ffc2ad',42);
    label('CLEARED',crossX,crossY-22,'#ffe8da',13);
  }
  if (install.orderIndex >= 2) {
    for (const [site, point] of Object.entries(SPONSOR_SITES)) {
      const [x,y] = planPoint(point);
      const active = site === install.sponsorSite;
      const audienceY = site === 'opening' ? y-69 : y+72;
      ink.strokeStyle = active ? '#c9ffff' : '#929d8d';
      ink.lineWidth = 2;
      ink.setLineDash([4,4]);
      ink.beginPath();
      ink.moveTo(x,y);
      ink.lineTo(x,audienceY);
      ink.stroke();
      ink.setLineDash([]);
      label(site === 'opening' ? 'OPENING GUESTS' : 'DELIVERY DRIVERS', site === 'opening' ? x+44 : x-16, audienceY-5, ink.strokeStyle, 12);
      if (!active) label('○',x,y+5,ink.strokeStyle,18);
    }
  }
  install.orders.forEach((order,index) => {
    const [x,y] = planPoint(order);
    const screen = install.screenAt(order);
    for (const neighbour of [{x:order.x-1,y:order.y},{x:order.x+1,y:order.y},{x:order.x,y:order.y-1},{x:order.x,y:order.y+1}]) {
      const key = tileKey(neighbour);
      if (key !== cabinet && !cables.has(key)) continue;
      const ghost = !screen || planned.has(key);
      ink.strokeStyle = ghost ? '#bcf1f0' : key === cabinet || reachable.has(key) ? '#ffd47e' : '#ef9b88';
      ink.lineWidth = ghost ? 3 : 4;
      ink.setLineDash(ghost ? [4,4] : []);
      ink.beginPath();
      ink.moveTo(...planPoint(neighbour));
      ink.lineTo(x,y);
      ink.stroke();
    }
    ink.setLineDash([]);
    ink.fillStyle = '#122324';
    ink.fillRect(x-23,y-15,46,31);
    const assigned = index < install.orderIndex;
    const online = Boolean(screen?.connected);
    ink.strokeStyle = screen?.connected ? '#b4e9be' : screen ? '#ffa991' : '#b9bb9d';
    ink.lineWidth = 3;
    ink.strokeRect(x-23,y-15,46,31);
    label(String.fromCharCode(65+index),x-27,y+19,'#f7e9c2',12);
    if (online) {
      ink.fillStyle = '#284c55';
      ink.fillRect(x-19,y-11,38,23);
      label(assigned ? ['SHOPS →','PARCELS →','½ KITCHEN'][index] : 'TEST CARD',x,y+3,'#e8ffde',7);
    }
    label(screen ? screen.connected ? 'ONLINE' : 'NO FEED' : 'EMPTY',x,y-22,ink.strokeStyle,13);
    if (index < 2) label(['ARRIVALS','PARCELS'][index],x,y-40,'#e9e4c2',12);
  });
  for (const [index,route] of INSTALLATION_WALKS.entries()) {
    if (index === 3 && install.sponsorSite !== 'delivery') continue;
    const destination = route.onward.at(-1)!;
    const [x,y] = planPoint(destination);
    ink.fillStyle = '#264737';
    ink.fillRect(x-4,y+3,9,8);
    ink.fillStyle = coats[index];
    ink.fillRect(x-2,y+5,5,4);
  }
  drawVisitors();
  drawFacilities(crossX,crossY);
  if (preview) {
    const future = newRouteTiles(install.network, preview.tiles);
    const [x,y] = planPoint(future.at(-1) || install.network.cabinet);
    if (future.length) label(money(future.length*CABLE_OPTIONS.tape.cost),x+30,y+24,'#c9ffff',15);
  }
}

const cablePoints: {point:Point; button:HTMLButtonElement}[] = [];
for (let y = 5; y <= 9; y++) {
  for (let x = 8; x <= 14; x++) {
    const point = {x,y};
    const [px,py] = planPoint(point);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cable-point';
    button.style.left = px/plan.width*100 + '%';
    button.style.top = py/plan.height*100 + '%';
    button.addEventListener('click', event => {
      const before = new Set(install.network.screens.filter(screen => screen.connected));
      const wasReady = install.readyToOpen;
      let result: string;
      if (cableTool === 'lift') result = install.lift(x,y);
      else {
        result = install.lay(x,y,cableTool);
        if (result.startsWith('Laid')) {
          result = cableTool === 'conduit' ? 'Conduit fitted. Facilities can drive over it with a clear conscience.' :
            x === DELIVERY_CROSSING.x && y === DELIVERY_CROSSING.y ?
              'Tape down across the delivery crossing. Facilities has scheduled its removal.' :
              'Tape down at tile ' + (x+1) + ',' + (y+1) + '. Cable stock and budget updated.';
        }
      }
      const newlyOnline = install.orders.filter(site => {
        const screen = install.screenAt(site);
        return screen?.connected && !before.has(screen);
      });
      const lostFeed = install.orders.filter(site => {
        const screen = install.screenAt(site);
        return screen && !screen.connected && before.has(screen);
      });
      if (newlyOnline.length) result += ' Picture restored: ' + newlyOnline.map(site => site.name).join(', ') + '.';
      if (lostFeed.length) result += ' No feed: ' + lostFeed.map(site => site.name).join(', ') + '.';
      installElement('notice').textContent = !wasReady && install.readyToOpen ?
        'Feed restored. All three screens are ready for opening.' : result;
      renderInstallation();
      if (event.detail === 0 && button.hidden) {
        const nearby = cablePoints.find(item => item.button.tabIndex === 0 &&
          Math.abs(item.point.x-x) + Math.abs(item.point.y-y) === 1);
        (nearby?.button ?? cablePoints.find(item => item.button.tabIndex === 0)?.button ??
          document.querySelector<HTMLButtonElement>('#commission:not([hidden]):not(:disabled), #open-extension:not([hidden]):not(:disabled)'))?.focus();
      }
    });
    installElement('cable-points').append(button);
    cablePoints.push({point,button});
  }
}

function updateCablePoints() {
  const planned = new Set(newRouteTiles(install.network,preview?.tiles ?? []).map(tileKey));
  for (const {point:{x,y},point,button} of cablePoints) {
    const key = tileKey(point);
    const installed = install.network.cables.get(key);
    const issue = cableTool === 'lift' ? null : install.cableIssue(x,y,cableTool);
    const canAct = !opened && !clearanceInProgress && (cableTool === 'lift' ? Boolean(installed) : !issue || issue.includes('reserved'));
    const previewed = !opened && !clearanceInProgress && planned.has(key);
    button.dataset.state = installed && cableTool === 'lift' && !opened ? 'live' :
      canAct || previewed ? previewed ? 'preview' : 'available' : 'blocked';
    button.hidden = !canAct && !previewed;
    button.setAttribute('aria-disabled',String(!canAct));
    button.tabIndex = canAct ? 0 : -1;
    button.textContent = installed ? '−' : canAct ? '+' : previewed ? '·' : '';
    const crossing = x === DELIVERY_CROSSING.x && y === DELIVERY_CROSSING.y ? ' · delivery crossing' : '';
    button.setAttribute('aria-label',(cableTool === 'lift' ? 'Lift cable' : 'Lay ' + cableTool) +
      ' at tile ' + (x+1) + ',' + (y+1) + crossing);
  }
}

installElement('cable-tools').addEventListener('change', event => {
  cableTool = (event.target as HTMLInputElement).value as typeof cableTool;
  installElement('notice').textContent = cableTool === 'lift' ? 'Lift a reusable piece of cable for full credit.' :
    cableTool === 'conduit' ? 'Conduit costs £60 per tile. Facilities leaves it in place.' :
      'Gaffer tape costs £10 per tile. Facilities will lift tape from the crossing.';
  renderInstallation();
});

function renderInstallation() {
  const order = install.currentOrder;
  const mounted = order && install.screenAt(order);
  const remaining = install.displayReserve;
  installElement('balance').textContent = money(install.network.cash) + ' left';
  installElement('order-title').textContent = opened ? 'Extension open' : clearanceInProgress ? 'Facilities at the crossing' : order ?
    `Work order ${install.orderIndex+1} of 3 · ${order.name}` : 'Opening-day check';
  installElement('reserve').textContent = remaining ? money(remaining) + ' still needed for displays. Plan cable with what’s left.' : '';
  const mount = installElement<HTMLButtonElement>('mount');
  mount.hidden = !order || Boolean(mounted);
  mount.disabled = install.network.cash < mountCost;
  const commission = installElement<HTMLButtonElement>('commission');
  commission.hidden = !order;
  commission.disabled = !install.canSignOff();
  installElement('open-extension').hidden = Boolean(order) || opened || clearanceInProgress;
  installElement<HTMLButtonElement>('open-extension').disabled = !install.readyToOpen;
  const sitePicker = installElement<HTMLFieldSetElement>('sponsor-sites');
  sitePicker.hidden = install.orderIndex !== 2;
  sitePicker.disabled = Boolean(mounted);
  const mainTiles = install.network.cables.has(tileKey(DELIVERY_CROSSING)) ? CROSSING_RUN : SHOPFRONT_RUN;
  const openingCableCost = newRouteTiles(install.network,[...mainTiles[1],...mainTiles[2]]).length*CABLE_OPTIONS.tape.cost;
  installElement('opening-site-cost').textContent = '· about ' + money(openingCableCost) + ' cable';
  installElement('sponsor-sightline').textContent = install.sponsorSite === 'opening'
    ? 'Opening guests can see the advert here. Extra cable: ' + money(openingCableCost) + '.'
    : 'The cabinet is next door. Extra cable: £0. Delivery drivers see the advert. Opening guests see the back of the display.';
  installElement('installation-next').textContent = opened ? 'Read the certificate, then replay or choose another contract.' :
    clearanceInProgress ? 'Watch the delivery crossing and see which displays keep their picture.' :
    !order ? install.readyToOpen ? 'Choose Open the extension to finish.' : 'Extend live cable around the cleared tile, or lay conduit across it.' :
    install.canSignOff() ? 'Choose Put message on screen and sign off.' :
    mounted?.connected ? 'Reconnect any earlier display marked NO FEED before signing off.' :
    cableTool === 'lift' ? 'Select a cable tile marked − to lift it, or switch back to Lay tape.' :
    mounted ? 'Select highlighted squares to extend a live cable to the display.' :
    install.orderIndex === 2 ? 'Compare the sponsor sites, then mount the display and connect it.' :
    'Mount the display or select a highlighted square beside the cabinet.';
  const list = installElement('screen-list');
  list.replaceChildren();
  install.orders.forEach((site,index) => {
    const screen = install.screenAt(site);
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = String.fromCharCode(65+index) + ' · ' + site.name;
    name.style.borderInlineStart = '4px solid ' + coats[index === 2 && install.sponsorSite === 'delivery' ? 3 : index];
    name.style.paddingInlineStart = '5px';
    const state = document.createElement('span');
    state.className = 'state';
    state.dataset.state = screen ? screen.connected ? 'online' : 'dark' : 'empty';
    state.textContent = screen ? screen.connected ? 'Online' : 'No feed' : 'Not mounted';
    const copy = document.createElement('small');
    const audience = index === 2 ? SPONSOR_SITES[install.sponsorSite].audience : audiences[index];
    const signed = index < install.orderIndex;
    const reaction = index === 2 && install.sponsorSite === 'delivery' ? deliveryReaction : outageReactions[index];
    copy.textContent = audience + ' see ' + (screen?.connected ?
      (signed ? '“' + site.content + '”.' : 'a test card.') :
      screen ? 'a blank screen.' : 'an empty mount.');
    if (signed && screen && !screen.connected) copy.textContent += ' ' + reaction;
    if (index === 2 && install.sponsorSite === 'delivery') copy.textContent += ' Opening guests still have no advert.';
    const traffic = document.createElement('small');
    traffic.className = 'audience-traffic';
    traffic.dataset.traffic = String(index);
    item.append(name,state,copy,traffic);
    list.append(item);
  });
  const options = installElement('route-options');
  options.replaceChildren();
  for (const route of opened || clearanceInProgress ? [] : routeOptions()) {
    const tiles = newRouteTiles(install.network,route.tiles);
    if (!tiles.length) continue;
    const cost = tiles.length*CABLE_OPTIONS.tape.cost;
    const card = document.createElement('div');
    card.className = 'route-choice';
    const routeName = document.createElement('strong');
    routeName.textContent = route.name + ' · ' + money(cost);
    const hint = document.createElement('p');
    hint.textContent = route.detail;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const show = document.createElement('button');
    show.className = 'btn';
    show.textContent = 'Preview on map · ' + money(cost);
    show.setAttribute('aria-label','Preview ' + route.name.toLowerCase() + ' · ' + money(cost));
    show.addEventListener('click', () => {
      preview = route;
      installElement('notice').textContent = route.name + ' · ' + tiles.length + ' tape tiles · ' + money(cost) + '. ' + route.detail;
      installElement('installation-next').textContent = 'Select the highlighted squares along the dashed route, or lay your own route.';
      drawPlan();
      updateCablePoints();
    });
    actions.append(show);
    card.append(routeName,hint,actions);
    options.append(card);
  }
  const clearance = install.clearance;
  installElement('clearance-report').hidden = !clearance;
  if (clearance) {
    const dark = clearance.dark;
    const survived = clearance.survived;
    const affected = dark.length === 3 ? 'The delivery route was cleared on schedule. So were all three displays.'
      : dark.length ? dark.join(' and ') + ' went dark. ' + survived.join(' and ') + ' stayed online on a separate feed.'
      : install.network.cables.get(tileKey(DELIVERY_CROSSING)) === 'conduit' ?
        'All three displays stayed online. Facilities drove over the conduit and filed no objection.' :
        'All three displays stayed online. Facilities has recorded the absence of cable.';
    installElement('clearance-story').textContent = (clearance.removed ? 'Facilities lifted the marked crossing cable. ' : '') + affected;
  }
  installElement('route-guide').hidden = !options.childElementCount;
  const tools = installElement('cable-tools');
  tools.hidden = opened;
  tools.inert = clearanceInProgress;
  tools.style.visibility = clearanceInProgress ? 'hidden' : '';
  drawPlan();
  updateCablePoints();
  updateAudienceTraffic();
}

installElement('mount').addEventListener('click', () => {
  const message = install.mountCurrentScreen();
  installElement('notice').textContent = message;
  renderInstallation();
  document.querySelector<HTMLButtonElement>('#commission:not(:disabled), #route-options button')?.focus();
});
function runClearance() {
  clearanceInProgress = true;
  const scene = installElement('installation-scene');
  const notice = installElement('notice');
  const tapeAcross = install.network.cables.get(tileKey(DELIVERY_CROSSING)) === 'tape';
  scene.dataset.phase = 'approach';
  notice.textContent = 'Facilities van approaching the delivery crossing. The site has stopped for a clipboard.';
  renderInstallation();
  notice.focus({preventScroll:true});
  const reduced = reduceInstallationMotion.matches;
  const duration = reduced ? 850 : 3000;
  const start = performance.now();
  function frame(now:number) {
    const progress = Math.min(1,(now-start)/duration);
    facilitiesProgress = reduced ? progress < .4 ? .32 : .6 : progress;
    if (progress >= .27 && scene.dataset.phase === 'approach') {
      scene.dataset.phase = 'inspection';
      notice.textContent = tapeAcross ? 'Facilities has found surface cable. It is now gathering evidence by the metre.' :
        'Facilities checks the crossing. The clipboard is deployed.';
    }
    if (progress >= .52 && install.clearDeliveryCrossing()) {
      scene.dataset.phase = 'cleared';
      const clearance = install.clearance!;
      notice.textContent = clearance.dark.length ?
        'Facilities lifted the tape. No feed: ' + clearance.dark.join(', ') + '.' :
        clearance.removed ? 'Facilities lifted the tape. The displays stayed on their other feed.' :
          'Facilities passed through. Every audience still has a picture.';
      renderInstallation();
    }
    if (progress < 1) {
      drawPlan();
      requestAnimationFrame(frame);
      return;
    }
    clearanceInProgress = false;
    scene.dataset.phase = 'complete';
    renderInstallation();
  }
  requestAnimationFrame(frame);
}

installElement('commission').addEventListener('click', () => {
  const message = install.signOffCurrentOrder();
  preview = undefined;
  if (!install.currentOrder) {
    runClearance();
    return;
  }
  installElement('notice').textContent = message;
  renderInstallation();
  document.querySelector<HTMLButtonElement>('#mount:not([hidden])')?.focus();
});
installElement('open-extension').addEventListener('click', () => {
  if (!install.readyToOpen) return;
  opened = true;
  installElement('notice').textContent = 'The extension is open. All three screens have a feed.';
  const dark = install.clearance?.dark ?? [];
  installElement('certificate-story').textContent = dark.length ?
    dark.join(', ') + ' lost their feed when Facilities lifted the crossing cable. Your reroute restored service. All three displays were live at opening. The ribbon was also cut. ' + money(install.network.cash) + ' left.'
    : 'All three displays stayed live when Facilities cleared the crossing. The ribbon was cut. The cable was not. ' + money(install.network.cash) + ' left.';
  if (install.sponsorSite === 'delivery') {
    installElement('certificate-heading').textContent = 'Certificate of Adequacy · Sponsor requirement outstanding';
    installElement('certificate-story').textContent += ' The advert reached the delivery drivers. Picture excellent. Opening guests behind it.';
  }
  const replayBrief = install.sponsorSite === 'delivery' ? 'Try delivering the advert to the opening queue.' :
    dark.length ? 'Try an opening with zero outages.' :
    install.network.cash < 100 ? 'Try opening with £100 left and all three screens still live.' :
    'Budget returned with £100 or more unspent. Procurement is investigating.';
  installElement('replay-brief').textContent = replayBrief;
  installElement('certificate').hidden = false;
  renderInstallation();
  installElement('certificate-heading').focus();
});
installElement('sponsor-sites').addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  if (!install.chooseSponsorSite(input.value as SponsorSite)) return;
  preview = undefined;
  installElement('notice').textContent = SPONSOR_SITES[install.sponsorSite].audience + ' are in view. Compare the cable cost before mounting.';
  renderInstallation();
});
installElement('replay').addEventListener('click', () => location.reload());
renderInstallation();

let lastCrowdFrame = performance.now();
function animateInstallationVisitors(now:number) {
  const elapsed = now - lastCrowdFrame;
  if (elapsed >= 32) {
    lastCrowdFrame = now;
    crowd.step(Math.min(.12,elapsed/1000),readableDisplays(),install.sponsorSite === 'delivery');
    if (!clearanceInProgress) drawPlan();
    updateAudienceTraffic();
  }
  requestAnimationFrame(animateInstallationVisitors);
}
requestAnimationFrame(animateInstallationVisitors);
