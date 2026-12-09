type InstallationRoute = {name:string; detail:string; tiles:Point[]; main?:'crossing'|'shopfront'};

const install = new InstallationContract();
const installElement = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const plan = installElement<HTMLCanvasElement>('plan');
const ink = plan.getContext('2d')!;
const money = (amount:number) => '£' + amount;
const mountCost = DISPLAY_OPTIONS.budget.cost + PLAYER_OPTIONS.stick.cost;
const tileKey = ({x,y}:Point) => `${x},${y}`;
const planPoint = ({x,y}:Point):[number,number] => [118 + (x-8)*82, 58 + (y-5)*49];
let mainRun:InstallationRoute['main'];
let preview:InstallationRoute | undefined;
let opened = false;
let routedOrder = -1;

function routeOptions(): InstallationRoute[] {
  const order = install.orderIndex;
  if (order === 0) return [
    {name:'Temporary crossing', detail:'Shorter and cheaper. Facilities will lift this cable before opening.', tiles:CROSSING_RUN[0], main:'crossing'},
    {name:'Shopfront route', detail:'Runs around the delivery crossing and stays in place.', tiles:SHOPFRONT_RUN[0], main:'shopfront'}
  ];
  if (order === 2 && install.sponsorSite === 'delivery') return [];
  if (order === 1 || order === 2) {
    const crossing = mainRun === 'crossing';
    const mainTiles = crossing ? CROSSING_RUN : SHOPFRONT_RUN;
    const shared = {name:'Extend the ' + (crossing ? 'crossing run' : 'shopfront run'),
      detail: crossing ? 'Shares the first screen’s feed. Clearance can take both down.' : 'Shares the first screen’s feed and avoids clearance.',
      tiles: order === 2 ? [...mainTiles[1], ...mainTiles[2]] : mainTiles[1]};
    return order === 1 ? [shared, {name:'Give parcels a separate feed', detail:'Runs behind the units. The parcel display can stay online if the entrance goes dark.', tiles:PARCEL_BRANCH}] : [shared];
  }
  return install.readyToOpen ? [] : [{name:'Bypass the crossing', detail:'Reconnects the isolated run from the shopfront side.', tiles:CROSSING_BYPASS}];
}

function drawPlan() {
  ink.fillStyle = '#223b31';
  ink.fillRect(0,0,plan.width,plan.height);
  ink.fillStyle = '#374f3b';
  ink.fillRect(18,34,684,48);
  ink.fillStyle = '#43594b';
  ink.fillRect(18,183,684,47);
  ink.fillStyle = '#536d51';
  ink.fillRect(18,242,684,44);
  const [crossX,crossY] = planPoint(DELIVERY_CROSSING);
  ink.fillStyle = '#78664c';
  ink.fillRect(crossX-25,crossY-30,50,61);
  for (let offset = -18; offset < 20; offset += 9) {
    ink.fillStyle = '#c2a16c';
    ink.fillRect(crossX+offset,crossY-28,4,8);
    ink.fillRect(crossX+offset,crossY+20,4,8);
  }
  const label = (value:string,x:number,y:number,colour='#f7e9c2', size=16) => {
    ink.fillStyle = colour;
    ink.font = `bold ${size}px Tahoma, sans-serif`;
    ink.textAlign = 'center';
    ink.fillText(value,x,y);
  };
  label('SERVICE LANE',525,26);
  label('DELIVERY CROSSING',164,245,'#f5d597',13);
  label('SHOPFRONT WALKWAY',546,303);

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
      ink.strokeStyle = ghost ? '#bcf1f0' : reachable.has(key) ? '#ffd47e' : '#ef9b88';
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
  ink.fillRect(cx-13,cy-19,26,34);
  label('CABINET',cx,cy+32,'#eff5d9',13);
  if (install.clearance?.removed) {
    label('×',crossX,crossY+8,'#ffc2ad',42);
    label('CLEARED',crossX,crossY-22,'#ffe8da',13);
  }
  if (install.orderIndex >= 2) {
    for (const [site, point] of Object.entries(SPONSOR_SITES)) {
      const [x,y] = planPoint(point);
      const active = site === install.sponsorSite;
      const audienceY = site === 'opening' ? y-68 : y+86;
      ink.strokeStyle = active ? '#c9ffff' : '#929d8d';
      ink.lineWidth = 2;
      ink.setLineDash([4,4]);
      ink.beginPath();
      ink.moveTo(x,y);
      ink.lineTo(x,audienceY);
      ink.stroke();
      ink.setLineDash([]);
      label(site === 'opening' ? 'OPENING GUESTS' : 'DELIVERY DRIVERS', site === 'opening' ? x : 85, audienceY-5, ink.strokeStyle, 12);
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
    ink.strokeStyle = screen?.connected ? '#b4e9be' : screen ? '#ffa991' : '#b9bb9d';
    ink.lineWidth = 3;
    ink.strokeRect(x-23,y-15,46,31);
    label(String.fromCharCode(65+index),x,y+7);
    label(screen ? screen.connected ? 'ONLINE' : 'NO FEED' : 'EMPTY',x,y-22,ink.strokeStyle,13);
    if (index < 2) label(['ARRIVALS','PARCELS'][index],x,y-40,'#e9e4c2',12);
  });
  if (preview) {
    const future = newRouteTiles(install.network, preview.tiles);
    const [x,y] = planPoint(future.at(-1) || install.network.cabinet);
    label(money(future.length*CABLE_OPTIONS.tape.cost),x+26,y+23,'#c9ffff',15);
  }
}

function renderInstallation() {
  const order = install.currentOrder;
  const mounted = order && install.screenAt(order);
  const remaining = install.orders.filter(site => !install.screenAt(site)).length*mountCost;
  installElement('balance').textContent = money(install.network.cash) + ' left';
  installElement('order-title').textContent = opened ? 'Extension open' : order ?
    `Work order ${install.orderIndex+1} of 3 · ${order.name}` : 'Opening-day check';
  installElement('reserve').textContent = remaining ? money(remaining) + ' still needed for displays. Plan cable with what’s left.' : '';
  const mount = installElement<HTMLButtonElement>('mount');
  mount.hidden = !order || Boolean(mounted);
  mount.disabled = install.network.cash < mountCost;
  const commission = installElement<HTMLButtonElement>('commission');
  commission.hidden = !order;
  commission.disabled = !mounted?.connected;
  installElement('open-extension').hidden = Boolean(order) || opened;
  installElement<HTMLButtonElement>('open-extension').disabled = !install.readyToOpen;
  const sitePicker = installElement<HTMLFieldSetElement>('sponsor-sites');
  sitePicker.hidden = install.orderIndex !== 2;
  sitePicker.disabled = Boolean(mounted) || routedOrder === 2;
  const mainTiles = mainRun === 'crossing' ? CROSSING_RUN : SHOPFRONT_RUN;
  const openingCableCost = newRouteTiles(install.network,[...mainTiles[1],...mainTiles[2]]).length*CABLE_OPTIONS.tape.cost;
  installElement('opening-site-cost').textContent = '· ' + money(openingCableCost) + ' cable';
  installElement('sponsor-sightline').textContent = install.sponsorSite === 'opening'
    ? 'Opening guests can see the advert here. Extra cable: ' + money(openingCableCost) + '.'
    : 'The cabinet is next door. Extra cable: £0. Delivery drivers see the advert. Opening guests see the back of the display.';
  installElement('installation-next').textContent = opened ? 'Read the certificate, then replay or choose another contract.' :
    !order ? install.readyToOpen ? 'Choose Open the extension to finish.' : 'Preview or lay the bypass to restore the feeds.' :
    mounted?.connected ? 'Choose Put message on screen and sign off.' :
    mounted ? 'Lay a cable route to connect the display.' :
    install.orderIndex === 2 && routedOrder !== 2 ? 'Compare the sponsor sites, then mount the display and connect it.' :
    routedOrder === install.orderIndex ? 'Choose Mount display to install the screen.' :
    'Preview a cable route and mount the display. Either can go in first.';
  const list = installElement('screen-list');
  list.replaceChildren();
  install.orders.forEach((site,index) => {
    const screen = install.screenAt(site);
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = String.fromCharCode(65+index) + ' · ' + site.name;
    const state = document.createElement('span');
    state.className = 'state';
    state.dataset.state = screen ? screen.connected ? 'online' : 'dark' : 'empty';
    state.textContent = screen ? screen.connected ? 'Online' : 'No feed' : 'Not mounted';
    const copy = document.createElement('small');
    copy.textContent = (index < install.orderIndex ? 'Assigned message · ' : 'Required message · ') + site.content +
      ' · ' + ['Faces arriving shoppers','Faces the collection queue','Faces ' + SPONSOR_SITES[install.sponsorSite].audience.toLowerCase()][index];
    item.append(name,state,copy);
    list.append(item);
  });
  const options = installElement('route-options');
  options.replaceChildren();
  for (const route of opened || routedOrder === install.orderIndex || mounted?.connected ? [] : routeOptions()) {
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
      installElement('notice').textContent = route.name + ' · ' + tiles.length + ' cable tiles · ' + money(cost) + '. ' + route.detail;
      installElement('installation-next').textContent = 'Choose Lay ' + route.name.toLowerCase() +
        ' to install the previewed cable, or compare another option if available.';
      drawPlan();
    });
    const lay = document.createElement('button');
    lay.className = 'btn';
    lay.textContent = 'Lay ' + route.name.toLowerCase() + ' · ' + money(cost);
    lay.disabled = install.network.cash - cost < remaining;
    lay.addEventListener('click', () => {
      for (const {x,y} of tiles) install.lay(x,y,'tape');
      mainRun ??= route.main;
      routedOrder = install.orderIndex;
      preview = undefined;
      const message = install.clearance ? 'Feed restored. All three displays are ready for opening.' : route.name + ' laid for ' + money(cost) + '.';
      installElement('notice').textContent = message;
      renderInstallation();
      document.querySelector<HTMLButtonElement>('#commission:not(:disabled):not([hidden]), #mount:not([hidden]), #open-extension:not(:disabled):not([hidden])')?.focus();
    });
    actions.append(show,lay);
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
      : 'All three displays stayed online. Facilities has recorded the absence of cable.';
    installElement('clearance-story').textContent = (clearance.removed ? 'Facilities lifted the marked crossing cable. ' : '') + affected;
  }
  drawPlan();
}

installElement('mount').addEventListener('click', () => {
  const message = install.mountCurrentScreen();
  installElement('notice').textContent = message;
  renderInstallation();
  document.querySelector<HTMLButtonElement>('#commission:not(:disabled), #route-options button')?.focus();
});
installElement('commission').addEventListener('click', () => {
  const message = install.signOffCurrentOrder();
  const clearance = install.clearance;
  installElement('notice').textContent = clearance ? clearance.dark.length ?
    'Facilities lifted the crossing cable. No feed: ' + clearance.dark.join(', ') + '.' :
    'Facilities cleared the crossing. All three screens stayed online.' : message;
  preview = undefined;
  renderInstallation();
  document.querySelector<HTMLButtonElement>('#route-options button, #mount:not([hidden]), #open-extension:not(:disabled):not([hidden])')?.focus();
});
installElement('open-extension').addEventListener('click', () => {
  if (!install.readyToOpen) return;
  opened = true;
  installElement('notice').textContent = 'The extension is open. All three screens have a feed.';
  const dark = install.clearance?.dark ?? [];
  installElement('certificate-story').textContent = dark.length ?
    dark.join(', ') + ' lost their feed when Facilities lifted the crossing cable. Your bypass restored service. All three displays were live at opening. The ribbon was also cut. ' + money(install.network.cash) + ' left.'
    : 'All three displays stayed live when Facilities cleared the crossing. The ribbon was cut. The cable was not. ' + money(install.network.cash) + ' left.';
  if (install.sponsorSite === 'delivery') {
    installElement('certificate-heading').textContent = 'Certificate of Adequacy · Sponsor requirement outstanding';
    installElement('certificate-story').textContent += ' The advert reached the delivery drivers. Picture excellent. Opening guests behind it.';
  }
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
