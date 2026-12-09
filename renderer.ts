class VenueRenderer {
  private ctx: CanvasRenderingContext2D;
  private W = 1120;
  private H = 660;
  private OX = 550;
  private OY = 68;
  private TW = 64;
  private TH = 32;
  private GRID = 16;

  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    canvas.width = this.W;
    canvas.height = this.H;
    this.ctx.imageSmoothingEnabled = false;
  }

  iso(x: number, y: number): [number, number] {
    return [this.OX + (x - y) * 32, this.OY + (x + y) * 16];
  }

  private unIso(sx: number, sy: number): [number, number] {
    const dx = sx - this.OX, dy = sy - this.OY;
    return [Math.round((dy / 16 + dx / 32) / 2), Math.round((dy / 16 - dx / 32) / 2)];
  }

  tileAt(cx: number, cy: number): Point | null {
    const r = (this.ctx.canvas as HTMLCanvasElement).getBoundingClientRect();
    const [gx, gy] = this.unIso((cx - r.left) * this.W / r.width, (cy - r.top) * this.H / r.height);
    return (gx >= 0 && gx < this.GRID && gy >= 0 && gy < this.GRID) ? { x: gx, y: gy } : null;
  }

  private diamond(cx: number, cy: number, fill: string, stroke?: string) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(cx, cy - 16); c.lineTo(cx + 32, cy); c.lineTo(cx, cy + 16); c.lineTo(cx - 32, cy);
    c.closePath(); c.fillStyle = fill; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }

  private box(cx: number, cy: number, w: number, h: number, top: string, left: string, right: string) {
    const c = this.ctx;
    const hw = w / 2;
    c.fillStyle = left;
    c.beginPath(); c.moveTo(cx - hw, cy); c.lineTo(cx, cy + hw * 0.5); c.lineTo(cx, cy + hw * 0.5 - h); c.lineTo(cx - hw, cy - h); c.closePath(); c.fill();
    c.fillStyle = right;
    c.beginPath(); c.moveTo(cx + hw, cy); c.lineTo(cx, cy + hw * 0.5); c.lineTo(cx, cy + hw * 0.5 - h); c.lineTo(cx + hw, cy - h); c.closePath(); c.fill();
    c.fillStyle = top;
    c.beginPath(); c.moveTo(cx, cy - hw * 0.5 - h); c.lineTo(cx + hw, cy - h); c.lineTo(cx, cy + hw * 0.5 - h); c.lineTo(cx - hw, cy - h); c.closePath(); c.fill();
  }

  private drawGrass(cx: number, cy: number, seed: number) {
    this.diamond(cx, cy, ['#315446','#365847','#2e5143','#315143'][seed % 4], '#294637');
    const c = this.ctx;
    c.fillStyle = '#3A5C4A';
    for (let i = 0; i < 3; i++) {
      const ox = ((seed * 7 + i * 13) % 20) - 10;
      const oy = ((seed * 11 + i * 17) % 10) - 5;
      c.fillRect(cx + ox, cy + oy, 2, 3);
    }
  }

  private drawPath(cx: number, cy: number, x: number, y: number) {
    const checker = (x + y) % 2 === 0;
    this.diamond(cx, cy, checker ? '#C4B49A' : '#B8A88E', '#A89878');
    const c = this.ctx;
    c.fillStyle = checker ? '#B8A88E' : '#C4B49A';
    c.fillRect(cx - 4, cy - 2, 3, 2);
    c.fillRect(cx + 4, cy + 2, 3, 2);
  }

  private drawShop(cx: number, cy: number, shop: { name: string; color: string }) {
    const c = this.ctx;
    const h = 28;
    // Shadow
    c.fillStyle = 'rgba(20,30,25,0.3)';
    c.beginPath(); c.moveTo(cx, cy + 8); c.lineTo(cx + 28, cy + 4); c.lineTo(cx + 20, cy + 12); c.lineTo(cx - 8, cy + 16); c.closePath(); c.fill();
    // Left wall
    c.fillStyle = '#8B7355';
    c.beginPath(); c.moveTo(cx - 32, cy); c.lineTo(cx, cy + 16); c.lineTo(cx, cy + 16 - h); c.lineTo(cx - 32, cy - h); c.closePath(); c.fill();
    // Right wall
    c.fillStyle = '#A0845C';
    c.beginPath(); c.moveTo(cx + 32, cy); c.lineTo(cx, cy + 16); c.lineTo(cx, cy + 16 - h); c.lineTo(cx + 32, cy - h); c.closePath(); c.fill();
    // Roof
    c.fillStyle = '#4A3728';
    c.beginPath(); c.moveTo(cx, cy - 16 - h - 4); c.lineTo(cx + 32, cy - h); c.lineTo(cx, cy + 16 - h); c.lineTo(cx - 32, cy - h); c.closePath(); c.fill();
    c.fillStyle = '#5C4433';
    c.beginPath(); c.moveTo(cx, cy - 16 - h - 4); c.lineTo(cx + 32, cy - h); c.lineTo(cx, cy - h + 4); c.lineTo(cx - 32, cy - h); c.closePath(); c.fill();
    // Awning
    c.fillStyle = shop.color;
    c.beginPath(); c.moveTo(cx - 28, cy - 4); c.lineTo(cx + 28, cy - 4); c.lineTo(cx + 24, cy - 10); c.lineTo(cx - 24, cy - 10); c.closePath(); c.fill();
    // Glazing
    c.fillStyle = 'rgba(140,200,220,0.5)';
    c.fillRect(cx - 20, cy - h + 6, 14, 10);
    c.fillRect(cx + 6, cy - h + 6, 14, 10);
    c.strokeStyle = '#6B5B45'; c.lineWidth = 1;
    c.strokeRect(cx - 20, cy - h + 6, 14, 10);
    c.strokeRect(cx + 6, cy - h + 6, 14, 10);
    // Sign panel
    c.fillStyle = '#1A1A2E';
    c.fillRect(cx - 18, cy - h - 2, 36, 8);
    c.fillStyle = '#E8D8B8';
    c.font = '6px monospace';
    c.textAlign = 'center';
    c.fillText(shop.name.substring(0, 8), cx, cy - h + 5);
    // Side highlight
    c.fillStyle = 'rgba(255,255,220,0.12)';
    c.fillRect(cx + 20, cy - h + 2, 4, h - 4);
  }

  private drawCabinet(cx: number, cy: number) {
    const c = this.ctx;
    this.box(cx, cy, 32, 22, '#658f62', '#2b4f3a', '#467254');
    c.fillStyle = '#555568';
    c.fillRect(cx - 8, cy - 16, 16, 4);
    c.fillStyle = '#7A7A90';
    c.fillRect(cx - 6, cy - 14, 12, 2);
    // Fake office sign
    c.fillStyle = '#C8B898';
    c.fillRect(cx - 10, cy - 22, 20, 5);
    c.fillStyle = '#2A2A38';
    c.font = '5px monospace';
    c.textAlign = 'center';
    c.fillText('OPS', cx, cy - 18);
  }

  private drawEntrance(cx: number, cy: number) {
    const c = this.ctx;
    // Posts
    c.fillStyle = '#4A4A5A';
    c.fillRect(cx - 14, cy - 18, 4, 18);
    c.fillRect(cx + 10, cy - 18, 4, 18);
    // Top bar
    c.fillStyle = '#5A5A6A';
    c.fillRect(cx - 14, cy - 20, 28, 3);
    // Lamp tops
    c.fillStyle = '#D4A844';
    c.fillRect(cx - 14, cy - 22, 4, 3);
    c.fillRect(cx + 10, cy - 22, 4, 3);
  }

  private drawScreen(cx: number, cy: number, screen: Screen) {
    const c = this.ctx;
    const h = screen.kind === 'totem' ? 24 : 16;
    const w = screen.kind === 'wall' ? 32 : screen.kind === 'commercial' ? 23 : 17;
    // Stand
    c.fillStyle = '#2A2A3A';
    c.fillRect(cx - 2, cy - 4, 4, 4);
    // Panel
    c.fillStyle = screen.connected ? (screen.fault ? '#1A0808' : '#0A1A2A') : '#0A0A12';
    c.fillRect(cx - w / 2, cy - h - 4, w, h);
    // CRT glow
    if (screen.connected && !screen.fault) {
      c.fillStyle = screen.glare ? '#4AE8E8' : '#2888C8';
      c.fillRect(cx - w / 2 + 2, cy - h - 2, w - 4, h - 4);
      c.fillStyle = '#60D868';
      c.fillRect(cx - w / 2 + 3, cy - h - 1, w - 6, 2);
    } else if (screen.connected && screen.fault) {
      c.fillStyle = '#D84420';
      c.fillRect(cx - w / 2 + 2, cy - h - 2, w - 4, h - 4);
      c.fillStyle = '#FF6830';
      c.fillRect(cx - 2, cy - h, 4, 4);
    }
    // Border
    c.strokeStyle = '#4A4A5A'; c.lineWidth = 1;
    c.strokeRect(cx - w / 2, cy - h - 4, w, h);
    // Totem pole
    if (screen.kind === 'totem') {
      c.fillStyle = '#3A3A4A';
      c.fillRect(cx - 1, cy - 4, 2, 4);
    }
  }

  private drawCable(sim: Simulation, x: number, y: number, style: CableKind) {
    const c = this.ctx;
    const [cx, cy] = this.iso(x, y);
    const colour = style === 'tape' ? '#ffd46a' : '#92f8d7';
    const broken = sim.cableBreaks.has(x + ',' + y);
    c.beginPath();
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      const cable = sim.cables.has(nx + ',' + ny);
      const terminal = (sim.cabinet.x === nx && sim.cabinet.y === ny) ||
        sim.screens.some(screen => screen.x === nx && screen.y === ny);
      if (!cable && !terminal) continue;
      const portion = terminal ? 1 : .5;
      const [ex,ey] = this.iso(x + dx*portion, y + dy*portion);
      c.moveTo(...(broken ? this.iso(x+dx*.24,y+dy*.24) : [cx,cy] as [number,number]));
      c.lineTo(ex,ey);
    }
    c.strokeStyle = '#173129';
    c.lineWidth = 8;
    c.stroke();
    c.strokeStyle = colour;
    c.lineWidth = 4;
    c.stroke();
    if (broken) return;
    c.fillStyle = '#173129';
    c.fillRect(cx - 5, cy - 4, 10, 8);
    c.fillStyle = colour;
    c.fillRect(cx - 3, cy - 2, 6, 4);
  }

  private cableAlert(x: number,y: number,text: string,offset: number) {
    const c = this.ctx;
    const [cx,cy] = this.iso(x,y);
    c.save();
    c.font = 'bold 17px monospace';
    c.textAlign = 'center';
    const width = c.measureText(text).width;
    c.fillStyle = '#3b251e';
    c.fillRect(cx-width/2-5,cy+offset-17,width+10,22);
    c.fillStyle = '#ffc0a1';
    c.fillText(text,cx,cy+offset);
    c.restore();
  }

  drawVisitor(cx: number, cy: number, dx: number, dy: number, jacket: string) {
    const c = this.ctx;
    // Shadow
    c.fillStyle = 'rgba(20,30,20,0.35)';
    c.fillRect(cx - 3, cy + 1, 6, 3);
    // Body
    c.fillStyle = jacket;
    c.fillRect(cx - 2, cy - 7, 5, 6);
    c.fillStyle = '#263b40';
    c.fillRect(cx - 2, cy - 1, 1, 3);
    c.fillRect(cx + 1, cy - 1, 1, 3);
    // Head
    c.fillStyle = '#E8C8A0';
    c.fillRect(cx - 2, cy - 12, 4, 4);
    // Direction indicator
    c.fillStyle = '#2A2A4A';
    c.fillRect(cx - 1 + dx, cy - 11 + dy, 2, 2);
  }

  private drawLamp(cx: number, cy: number) {
    const c = this.ctx;
    c.fillStyle = '#3A3A3A';
    c.fillRect(cx - 1, cy - 20, 2, 20);
    c.fillStyle = '#5A5A5A';
    c.fillRect(cx - 3, cy - 22, 6, 3);
    c.fillStyle = '#E8D070';
    c.fillRect(cx - 2, cy - 23, 4, 2);
  }

  private drawFountain(cx: number, cy: number) {
    const c = this.ctx;
    // Base
    c.fillStyle = '#8A8A7A';
    c.beginPath(); c.ellipse(cx, cy, 10, 5, 0, 0, Math.PI * 2); c.fill();
    // Water
    c.fillStyle = '#5888A8';
    c.beginPath(); c.ellipse(cx, cy - 1, 7, 3, 0, 0, Math.PI * 2); c.fill();
    // Spout
    c.fillStyle = '#9A9A8A';
    c.fillRect(cx - 1, cy - 8, 2, 8);
    c.fillStyle = '#78A8C8';
    c.fillRect(cx - 1, cy - 10, 2, 3);
  }

  private drawShrub(cx: number, cy: number) {
    const c = this.ctx;
    c.fillStyle = '#2A5A3A';
    c.beginPath(); c.ellipse(cx, cy - 4, 6, 5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#3A6A4A';
    c.beginPath(); c.ellipse(cx - 2, cy - 5, 4, 3, 0, 0, Math.PI * 2); c.fill();
  }

  private drawPlanter(cx: number, cy: number) {
    const c = this.ctx;
    c.fillStyle = '#8B6B4A';
    c.fillRect(cx - 5, cy - 6, 10, 6);
    c.fillStyle = '#A07850';
    c.fillRect(cx - 5, cy - 7, 10, 2);
    c.fillStyle = '#3A6A4A';
    c.beginPath(); c.ellipse(cx, cy - 10, 4, 4, 0, 0, Math.PI * 2); c.fill();
  }

  draw(sim: Simulation, hover: Point | null, selection: Point | null) {
    const c = this.ctx;
    // Clear with dark pine background
    c.fillStyle = '#182c25';
    c.fillRect(0, 0, this.W, this.H);
    c.fillStyle = '#203830';
    for (let y = 6; y < this.H; y += 10) for (let x = (y%20 ? 4 : 9); x < this.W; x += 10) c.fillRect(x,y,1,1);
    this.diamond(this.OX, this.OY + 15*32 + 10, '#233a30');

    // Service road (back edge)
    c.fillStyle = '#3A3A3A';
    for (let i = 0; i < this.GRID; i++) {
      const [rx, ry] = this.iso(i, -1);
      c.fillRect(rx - 16, ry - 4, 32, 8);
    }

    // Draw tiles back-to-front for depth
    interface Drawable { depth: number; fn: () => void; }
    const drawables: Drawable[] = [];

    // Ground layer first
    for (let y = 0; y < this.GRID; y++) {
      for (let x = 0; x < this.GRID; x++) {
        const [cx, cy] = this.iso(x, y);
        const tile = sim.grid[y][x];
        const depth = x + y;

        if (tile === 'grass') {
          this.drawGrass(cx, cy, x * 16 + y);
        } else {
          this.drawPath(cx, cy, x, y);
        }

        // Cables on path
        const cableKey = x + ',' + y;
        if (sim.cables.has(cableKey)) {
          const style = sim.cables.get(cableKey)!;
          drawables.push({ depth: depth - 0.4, fn: () => this.drawCable(sim, x, y, style) });
        }
      }
    }

    // Objects layer
    for (let y = 0; y < this.GRID; y++) {
      for (let x = 0; x < this.GRID; x++) {
        const [cx, cy] = this.iso(x, y);
        const tile = sim.grid[y][x];
        const depth = x + y;

        if (tile === 'shop') {
          const shop = sim.shops.find(s => s.x === x && s.y === y);
          if (shop) {
            drawables.push({ depth, fn: () => this.drawShop(cx, cy, shop) });
          }
        } else if (tile === 'cabinet') {
          drawables.push({ depth, fn: () => this.drawCabinet(cx, cy) });
        } else if (tile === 'entrance') {
          drawables.push({ depth, fn: () => this.drawEntrance(cx, cy) });
        }
      }
    }

    // Screens
    for (const scr of sim.screens) {
      const [cx, cy] = this.iso(scr.x, scr.y);
      const depth = scr.x + scr.y + 0.1;
      drawables.push({ depth, fn: () => this.drawScreen(cx, cy, scr) });
    }

    // Decorative elements on grass edges
    for (let y = 0; y < this.GRID; y++) {
      for (let x = 0; x < this.GRID; x++) {
        if (sim.grid[y][x] === 'grass' && !sim.cables.has(x + ',' + y)
            && !sim.screens.some(screen => screen.x === x && screen.y === y)) {
          const [cx, cy] = this.iso(x, y);
          const depth = x + y;
          const seed = (x * 31 + y * 17) % 13;
          if (seed === 0) {
            drawables.push({ depth: depth - 0.3, fn: () => this.drawShrub(cx + 8, cy - 2) });
          } else if (seed === 3) {
            drawables.push({ depth: depth - 0.3, fn: () => this.drawPlanter(cx - 6, cy + 2) });
          } else if (seed === 5) {
            drawables.push({ depth: depth - 0.3, fn: () => this.drawLamp(cx + 10, cy) });
          }
        }
      }
    }

    // Fountain at center-ish if path
    const fx = 8, fy = 8;
    if (fx < this.GRID && fy < this.GRID && sim.grid[fy][fx] === 'path') {
      const [fcx, fcy] = this.iso(fx, fy);
      drawables.push({ depth: fx + fy - 0.2, fn: () => this.drawFountain(fcx, fcy) });
    }

    // Visitors
    for (const v of sim.visitors) {
      const [cx, cy] = this.iso(v.x, v.y);
      const depth = v.x + v.y + 0.2;
      drawables.push({ depth, fn: () => this.drawVisitor(Math.round(cx), Math.round(cy), v.dx, v.dy, ['#764e61','#ddd4ac','#38577c','#ab7545','#749978'][v.id % 5]) });
    }

    // Sort by depth and render
    drawables.sort((a, b) => a.depth - b.depth);
    for (const d of drawables) d.fn();
    for (const key of sim.cableBreaks) {
      const [x,y] = key.split(',').map(Number);
      this.cableAlert(x,y,'× SNAG',6);
    }
    for (const screen of sim.screensWithoutCableFeed) {
      this.cableAlert(screen.x,screen.y,'NO FEED',-31);
    }

    // Hover highlight
    if (hover) {
      const [hx, hy] = this.iso(hover.x, hover.y);
      c.strokeStyle = '#A8E8C8';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(hx, hy - 16); c.lineTo(hx + 32, hy); c.lineTo(hx, hy + 16); c.lineTo(hx - 32, hy);
      c.closePath(); c.stroke();
      c.fillStyle = 'rgba(168,232,200,0.15)';
      c.fill();
    }

    // Selection highlight
    if (selection) {
      const [sx2, sy2] = this.iso(selection.x, selection.y);
      c.strokeStyle = '#D8A848';
      c.lineWidth = 2;
      c.setLineDash([4, 3]);
      c.beginPath();
      c.moveTo(sx2, sy2 - 16); c.lineTo(sx2 + 32, sy2); c.lineTo(sx2, sy2 + 16); c.lineTo(sx2 - 32, sy2);
      c.closePath(); c.stroke();
      c.setLineDash([]);
      c.fillStyle = 'rgba(216,168,72,0.12)';
      c.fill();
    }

    for (let i=0; i<Math.min(4,sim.engineers); i++) {
      const [x,y] = this.iso(sim.cabinet.x + 0.45 + i*0.23, sim.cabinet.y + 0.35);
      this.drawVisitor(Math.round(x), Math.round(y), 0, 0, '#e3ad42');
    }
  }
}
