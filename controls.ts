type Tool = 'inspect' | 'screen' | 'cable' | 'repair' | 'remove';

function uiElement<T extends HTMLElement>(id: string): T {
    const element = document.getElementById(id);
    if (!element) throw new Error('Missing interface element ' + id);
    return element as T;
}

const mapCanvas = uiElement<HTMLCanvasElement>('map');
const venueRenderer = new VenueRenderer(mapCanvas);
const modePicker = uiElement<HTMLSelectElement>('sandbox-mode');
const scenarioPicker = uiElement<HTMLSelectElement>('scenario');
const displayPicker = uiElement<HTMLSelectElement>('display');
const playerPicker = uiElement<HTMLSelectElement>('player');
const cablePicker = uiElement<HTMLSelectElement>('cable');
const notice = uiElement('notice');
const inspector = uiElement('inspector');
const ledgerDialog = uiElement<HTMLDialogElement>('ledger-dialog');
const outcomeDialog = uiElement<HTMLDialogElement>('outcome-dialog');
const helpDialog = uiElement<HTMLDialogElement>('help-dialog');
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const tools: Tool[] = ['inspect', 'screen', 'cable', 'repair', 'remove'];
const contractBriefings: Record<string, string> = {
    romsey: 'A bench has been installed for customers awaiting removal of the previous bench. The Authority requires the public to understand the distinction.',
    kings: 'The concourse clock has been authorised to show two times. One is for passengers. The other is for the clock contractor.',
    legacy: 'The approved screen schedule is printed on the back of a screen. Access is restricted while the schedule is running.'
};

let game = new Simulation('kings',42,true);
let speed = 0;
let tool: Tool = 'inspect';
let hover: Point | null = null;
let selection: Point | null = null;
let audio: AudioContext | null = null;
let soundEnabled = false;
let inspectorKey = '';

function addOption(select: HTMLSelectElement, key: string, label: string) {
    select.add(new Option(label, key));
}
for (const [key, value] of Object.entries(SCENARIO_OPTIONS)) addOption(scenarioPicker, key, value);
scenarioPicker.value = game.scenarioId;
for (const [key, value] of Object.entries(DISPLAY_OPTIONS)) addOption(displayPicker, key, value.name + ' · ' + gbp.format(value.cost));
for (const [key, value] of Object.entries(PLAYER_OPTIONS)) addOption(playerPicker, key, value.name + ' · ' + gbp.format(value.cost));
for (const [key, value] of Object.entries(CABLE_OPTIONS)) addOption(cablePicker, key, value.name + ' · ' + gbp.format(value.cost) + '/tile');

function textAt(id: string, text: string) { uiElement(id).textContent = text; }

function tone(frequency: number) {
    if (!soundEnabled || !audio) return;
    const start = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.setValueAtTime(frequency * 1.5, start + 0.045);
    gain.gain.setValueAtTime(0.035, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.13);
}

function report(message: string, error = false) {
    notice.textContent = message;
    notice.dataset.error = String(error);
}

function changeTool(next: Tool) {
    tool = next;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
        button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    }
    uiElement('screen-options').hidden = tool !== 'screen';
    uiElement('cable-options').hidden = tool !== 'cable';
    const hints: Record<Tool, string> = {
        inspect: 'Select a tile to see what you’re inspecting.',
        screen: 'Mount a display on a clear tile beside the cabinet or a connected cable.',
        cable: 'Lay cable outward from the comms cabinet. Each segment must touch the run.',
        repair: 'Select a snagged cable or a faulty display to repair it.',
        remove: 'Select a cable or display to decommission it.'
    };
    report(hints[tool]);
}

function changeSpeed(next: number) {
    speed = game.outcome === 'playing' ? next : 0;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
        button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === speed));
    }
}

function selectTile(point: Point, act: boolean) {
    selection = point;
    const { x, y } = point;
    if (act && game.outcome === 'playing' && tool !== 'inspect') {
        const balance = game.cash;
        const equipment = game.cables.size + game.screens.length;
        const actions: Record<Exclude<Tool, 'inspect'>, () => string> = {
            screen: () => game.build(x, y, displayPicker.value as DisplayKind, playerPicker.value as PlayerKind),
            cable: () => game.lay(x, y, cablePicker.value as CableKind),
            repair: () => game.repair(x, y),
            remove: () => game.remove(x, y)
        };
        const message = actions[tool]();
        const changed = balance !== game.cash || equipment !== game.cables.size + game.screens.length;
        tone(changed ? 390 : 260);
        report(message,!changed && message !== 'No repair needed.');
    }
    render();
}

function makeParagraph(text: string) {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
}

const tenantNotices: Record<string,string> = {
    'BAKERY': 'All bread is baked today. Yesterday’s bread is now a display model.',
    'KEY CUTTING': 'Two keys for the price of two. Duplicate pricing applies.',
    'LEFT LUGGAGE': 'Seventeen umbrellas in stock. Please describe the rain.',
    'TIME OFFICE': 'Opening hours are displayed on the clock outside. The clock is currently inside.',
    'FACILITIES': 'This door must remain closed. Please open it to report an open door.',
    'UNIT 14A': 'The A is permanent. The sign is awaiting approval.'
};

function populateInspector() {
    if (!selection) {
        if (inspectorKey) {
            textAt('inspection-tile','No tile selected');
            inspector.replaceChildren(makeParagraph('Select a tile to see what’s there. Select a screen to check its status or change its playlist.'));
        }
        inspectorKey = '';
        return;
    }
    const { x, y } = selection;
    const screen = game.screens.find(item => item.x === x && item.y === y);
    const cable = game.cables.get(x + ',' + y);
    const kind = game.grid[y][x];
    const brokenCable = game.cableBreaks.has(x + ',' + y);
    const lostFeed = Boolean(screen && game.screensWithoutCableFeed.has(screen));
    const key = JSON.stringify([x, y, kind, screen, cable, brokenCable, lostFeed, game.outcome]);
    if (key === inspectorKey) return;
    inspectorKey = key;
    const tileLabel = 'Tile ' + (x + 1) + ',' + (y + 1) + ' · ';
    if (!screen) {
        const terrain: Record<TileKind,[string,string]> = {
            grass: ['Grass', 'No equipment here. You can extend a connected cable or build a screen. The grass has raised no objection.'],
            path: ['Walkway', 'No equipment here. You can extend a connected cable or build a screen. The public is currently using it to get somewhere.'],
            cabinet: ['Comms cabinet', 'Start your cable run on a tile beside this cabinet. It is the source of every connection.'],
            shop: [game.shops.find(shop => shop.x === x && shop.y === y)?.name ?? 'Shop', 'Tenant premises. The lease permits shopping. It does not permit your screen.'],
            entrance: ['Public entrance', 'Keep this tile clear. The public has been authorised to enter.']
        };
        const [name, details] = cable
            ? [CABLE_OPTIONS[cable].name + (brokenCable ? ' · Snagged' : ''), brokenCable
                ? 'This tile breaks the run. Use Repair here to restore the feed.'
                : 'Cable installed. Removing it can take downstream screens offline.']
            : terrain[kind];
        textAt('inspection-tile', tileLabel + name);
        inspector.replaceChildren(makeParagraph(details));
        const tenantNotice = kind === 'shop' ? tenantNotices[name] : undefined;
        if (game.freeBuild && cable === 'tape' && !brokenCable) {
            const button = document.createElement('button');
            button.className = 'btn';
            button.textContent = 'Test a cable snag';
            button.addEventListener('click', () => {
                report(game.testCableSnag(x,y));
                render();
            });
            inspector.append(button);
        }
        if (kind === 'cabinet' || tenantNotice) {
            const label = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = tenantNotice ? 'Read the notice in the window' : 'Read the sticker inside the cabinet door';
            label.append(summary, makeParagraph(tenantNotice ?? '56K MODEM · Do not use the office telephone while the cabinet is making its noise. The Internet is in use.'));
            inspector.append(label);
        }
        return;
    }
    textAt('inspection-tile', tileLabel + DISPLAY_OPTIONS[screen.kind].name);
    const state = lostFeed ? 'No feed · cable snag' : screen.fault || (!screen.connected ? 'No connection' : screen.glare ? 'Online · glare warning' : 'Online');
    const select = document.createElement('select');
    select.className = 'picker';
    select.setAttribute('aria-label', 'Display playlist');
    for (const [value, label] of Object.entries(contentOptions)) addOption(select, value, label);
    select.value = screen.content;
    select.disabled = game.outcome !== 'playing';
    select.addEventListener('change', () => {
        report(game.setContent(x, y, select.value as ContentKind));
        render();
    });
    inspector.replaceChildren(makeParagraph(PLAYER_OPTIONS[screen.player].name + ' · ' + state), select);
    if (game.freeBuild && screen.connected && !screen.fault) {
        const button = document.createElement('button');
        button.className = 'btn';
        button.textContent = 'Give screen a test fault';
        button.addEventListener('click', () => {
            report(game.testScreenFault(x,y));
            render();
        });
        inspector.append(button);
    }
}

function render() {
    venueRenderer.draw(game, hover, selection);
    textAt('venue', game.scenarioName);
    textAt('period', 'Month ' + game.month + (game.freeBuild ? '' : ' / 12'));
    textAt('balance-label', game.freeBuild ? 'Estate balance' : 'Available funds');
    textAt('funds', gbp.format(game.cash));
    textAt('awareness', integer.format(game.awareness) + '%');
    textAt('uptime', game.screens.length ? integer.format(game.uptime) + '%' : '—');
    textAt('revenue', gbp.format(game.monthRevenue));
    textAt('power', integer.format(game.powerUsed) + (game.freeBuild ? '' : ' / ' + integer.format(game.powerLimit)) + ' W');
    textAt('engineers', String(game.engineers));
    textAt('objective-title',game.freeBuild ? 'Free build' : 'Contract terms');
    textAt('briefing', game.freeBuild ? 'Build as much as you like. Costs and power are recorded for the file.' : contractBriefings[game.scenarioId]);
    uiElement('objective').hidden = uiElement('goal-progress').hidden = game.freeBuild;
    textAt('objective', 'By month 12, reach ' + game.goal.awareness + '% awareness and ' + gbp.format(game.goal.revenue) + ' monthly ad receipts.');
    uiElement<HTMLProgressElement>('goal-progress').value = Math.min(100, 100 * game.awareness / game.goal.awareness);
    const at = hover || selection;
    textAt('cable-count','Cable tiles ' + game.cables.size);
    uiElement('cable-fault-status').hidden = !game.cableBreaks.size;
    const affected = [...game.screensWithoutCableFeed].map(screen => (screen.x+1) + ',' + (screen.y+1));
    textAt('cable-fault-status',game.cableBreaks.size + (game.cableBreaks.size === 1 ? ' cable snag. ' : ' cable snags. ') +
        (affected.length ? 'Screens without feed: ' + affected.join(' · ') + '.' : 'All working routes retain their feed.'));
    const preview = uiElement('placement-preview');
    preview.hidden = tool !== 'cable';
    if (tool === 'cable') {
        const kind = cablePicker.value as CableKind;
        const issue = at && game.cablePlacementIssue(at.x,at.y,kind);
        preview.dataset.blocked = String(Boolean(issue));
        const coordinates = at ? 'Tile ' + (at.x+1) + ',' + (at.y+1) + ' · ' : '';
        textAt('placement-preview',coordinates + (issue ?? (at ?
            'Ready to lay ' + CABLE_OPTIONS[kind].name + ' · ' + gbp.format(CABLE_OPTIONS[kind].cost) :
            'Point to a tile beside the cabinet to check it.')));
    }
    textAt('coordinate', at ? 'Tile ' + (at.x + 1) + ',' + (at.y + 1) : 'Tile —');
    const incidents = uiElement('incidents');
    const latestEvents = game.events.slice(0, 5);
    const incidentKey = JSON.stringify(latestEvents);
    if (incidents.dataset.current !== incidentKey) {
        incidents.dataset.current = incidentKey;
        incidents.replaceChildren(...latestEvents.map(message => {
            const item = document.createElement('li');
            item.textContent = message;
            return item;
        }));
    }
    populateInspector();
    if (game.outcome !== 'playing' && speed) {
        changeSpeed(0);
        tone(game.outcome === 'won' ? 540 : 140);
        textAt('outcome-title', game.outcome === 'won' ? 'Contract discharged' : 'Contract suspended');
        textAt('outcome-text', game.outcome === 'won'
            ? 'The Authority is satisfied that the general public has been exposed to sufficient information.'
            : (game.events[0] || 'The contract terms were not met.') + ' The equipment will remain on the inventory.');
        outcomeDialog.showModal();
    }
}

function restart() {
    game = new Simulation(scenarioPicker.value, 42, modePicker.value === 'free');
    hover = selection = null;
    inspectorKey = 'restart';
    changeSpeed(0);
    changeTool('inspect');
    report('Lay cable out from the green comms cabinet, then mount a screen beside the run.');
    render();
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
    button.addEventListener('click', () => changeTool(button.dataset.tool as Tool));
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
    button.addEventListener('click', () => changeSpeed(Number(button.dataset.speed)));
}

mapCanvas.addEventListener('pointermove', event => {
    hover = venueRenderer.tileAt(event.clientX, event.clientY);
    render();
});
mapCanvas.addEventListener('pointerleave', () => { hover = null; render(); });
mapCanvas.addEventListener('click', event => {
    const hit = venueRenderer.tileAt(event.clientX, event.clientY);
    if (hit) selectTile(hit, true);
});
mapCanvas.addEventListener('keydown', event => {
    const start = selection || game.cabinet;
    const moves: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]
    };
    if (event.key === 'Enter') {
        event.preventDefault();
        selectTile(start, true);
    } else if (moves[event.key]) {
        event.preventDefault();
        const [dx, dy] = moves[event.key];
        const clamp = (value: number) => Math.min(15, Math.max(0, value));
        hover = null;
        selectTile({ x: clamp(start.x + dx), y: clamp(start.y + dy) }, false);
    }
});
document.addEventListener('keydown', event => {
    if (event.target instanceof HTMLSelectElement || ledgerDialog.open || outcomeDialog.open || helpDialog.open || restartEstateDialog.open) return;
    const next = tools[Number(event.key) - 1];
    if (next) changeTool(next);
});
uiElement('hire').addEventListener('click', () => { report(game.hire()); tone(440); render(); });
cablePicker.addEventListener('change',render);
const restartEstateDialog = uiElement<HTMLDialogElement>('restart-estate-dialog');
uiElement('restart').addEventListener('click', () => {
    if (!game.tick && game.ledger.length <= 1) {
        restart();
        return;
    }
    restartEstateDialog.returnValue = 'keep';
    restartEstateDialog.showModal();
});
restartEstateDialog.addEventListener('close', () => {
    if (restartEstateDialog.returnValue === 'restart') restart();
});
uiElement('help').addEventListener('click', () => helpDialog.showModal());
uiElement('sound').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    if (soundEnabled) {
        audio ||= new AudioContext();
        audio.resume().then(() => tone(330)).catch(() => {});
    }
    uiElement('sound').setAttribute('aria-pressed', String(soundEnabled));
    textAt('sound', soundEnabled ? 'Sound on' : 'Sound off');
});
uiElement('ledger').addEventListener('click', () => {
    textAt('ledger-total', gbp.format(game.cash) + ' available · ' + integer.format(game.impressions) + ' billable gazes');
    uiElement('ledger-items').replaceChildren(...game.ledger.map(entry => {
        const row = document.createElement('tr');
        for (const value of ['M' + entry.month, entry.label, gbp.format(entry.amount)]) row.insertCell().textContent = value;
        return row;
    }));
    ledgerDialog.showModal();
});

render();
setInterval(() => {
    if (!speed || ledgerDialog.open || outcomeDialog.open || helpDialog.open || restartEstateDialog.open) return;
    for (let n = 0; n < speed; n++) game.step();
    render();
}, 100);
