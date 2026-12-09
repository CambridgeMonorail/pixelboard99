const STATION_MAP = {
  entrance:{x:7,y:3.6},
  concourse:{x:10,y:4},
  junction:{x:8.5,y:6.3},
  platforms:{1:{x:7,y:9},2:{x:10,y:9}}
} as const;

class StationMap {
  private readonly context:CanvasRenderingContext2D;
  private readonly scenery:HTMLCanvasElement;

  private readonly renderer:VenueRenderer;
  private readonly canvas:HTMLCanvasElement;

  constructor(renderer:VenueRenderer,canvas:HTMLCanvasElement) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.context = canvas.getContext('2d')!;
    this.drawScenery();
    this.scenery = document.createElement('canvas');
    this.scenery.width = canvas.width;
    this.scenery.height = canvas.height;
    this.scenery.getContext('2d')!.drawImage(canvas,0,0);
  }

  private surface(x:number,y:number,w:number,d:number,colour:string,lift = 0) {
    const c = this.context;
    c.beginPath();
    for (const [i,[gx,gy]] of [[x,y],[x+w,y],[x+w,y+d],[x,y+d]].entries()) {
      const [px,py] = this.renderer.iso(gx,gy);
      if (i) c.lineTo(px,py-lift);
      else c.moveTo(px,py-lift);
    }
    c.closePath();
    c.fillStyle = colour;
    c.fill();
  }

  private wall(x1:number,y1:number,x2:number,y2:number,height:number,colour:string) {
    const c = this.context;
    const [ax,ay] = this.renderer.iso(x1,y1);
    const [bx,by] = this.renderer.iso(x2,y2);
    c.beginPath();
    c.moveTo(ax,ay);
    c.lineTo(bx,by);
    c.lineTo(bx,by-height);
    c.lineTo(ax,ay-height);
    c.closePath();
    c.fillStyle = colour;
    c.fill();
  }

  private label(point:Point,text:string,active = false,offset = 17) {
    const [x,y] = this.renderer.iso(point.x,point.y);
    const c = this.context;
    c.font = 'bold 17px monospace';
    const w = c.measureText(text).width;
    c.fillStyle = active ? '#efd182' : '#203930';
    c.fillRect(x-w/2-5,y-offset-15,w+10,21);
    c.fillStyle = active ? '#203930' : '#fff4cf';
    c.textAlign = 'center';
    c.fillText(text,x,y-offset);
  }

  private drawScenery() {
    this.context.fillStyle = '#182c25';
    this.context.fillRect(0,0,this.canvas.width,this.canvas.height);
    this.surface(3,0,12,15,'#40554b');
    this.surface(4,1,10,14,'#62655b');
    for (const rail of [5.7,11.25]) {
      this.surface(rail-.3,.8,1.15,14,'#3a3934');
      for (let y=1;y<15;y+=.48) this.surface(rail-.24,y,1,.12,'#8c7d63');
      for (const beam of [rail,rail+.53]) this.surface(beam,.8,.075,14.1,'#c3bead');
    }
    this.surface(6.65,1.1,4.5,13.65,'#a9a698',5);
    for (let y=1.25;y<14.5;y+=.7) this.surface(6.7,y,4.4,.035,'#8e8d80',5);
    for (const edge of [6.74,10.99]) this.surface(edge,2.8,.09,11.8,'#f2ce73',5);
    this.wall(7.35,2.55,10.45,2.55,42,'#916d53');
    this.wall(10.45,1.2,10.45,2.55,42,'#694e3e');
    this.surface(7.3,1.12,3.2,1.51,'#594c43',42);
    this.label({x:8.9,y:1.9},'TICKET HALL',false,49);
    // Benches and the trolley bay leave the two walking routes unobstructed.
    for (const y of [10.9,12.9]) this.surface(8.25,y,1.3,.27,'#624b36',9);
    this.surface(8.1,5.1,1.6,.08,'#f7dda3',4);
    this.label({x:8.55,y:12.15},'QUEUE THIS SIDE',false,5);
    // Lost-property bin beside the ticket hall, clear of the junction.
    const [binX,binY] = this.renderer.iso(10.68,2.6);
    const c = this.context;
    c.fillStyle = '#455957';
    c.fillRect(binX-9,binY-13,18,13);
    for (const [offset,colour] of [[-5,'#dcbd76'],[0,'#7ca599'],[5,'#b37472']] as const) {
      c.fillStyle = colour;
      c.fillRect(binX+offset,binY-30,2,20);
      c.fillRect(binX+offset-2,binY-30,4,2);
    }
    this.label({x:11.5,y:1.1},'FOUND: 17 UMBRELLAS',false,24);

  }

  private static readonly zoom = 1.22;
  private static readonly centre = {x:600,y:328};

  cameraPoint(point:Point): [number,number] {
    const [x,y] = this.renderer.iso(point.x,point.y);
    const {zoom,centre} = StationMap;
    return [this.canvas.width/2+(x-centre.x)*zoom,this.canvas.height/2+(y-centre.y)*zoom];
  }

  draw(station:StationContract,time:number) {
    const c = this.context;
    const {zoom,centre} = StationMap;
    c.fillStyle = '#182c25';
    c.fillRect(0,0,this.canvas.width,this.canvas.height);
    c.save();
    c.translate(this.canvas.width/2,this.canvas.height/2);
    c.scale(zoom,zoom);
    c.translate(-centre.x,-centre.y);
    this.context.drawImage(this.scenery,0,0);
    if (!station.closed) {
      const track = station.departure.platform === 1 ? 5.6 : 11.2;
      for (const y of [6.5,9.55,12.6]) {
        this.wall(track+.84,y,track+.84,y+2.85,28,'#9d4839');
        this.wall(track,y+2.85,track+.84,y+2.85,28,'#6e3530');
        this.surface(track,y,.84,2.85,'#d3bd93',28);
        for (let pane=0; pane<4; pane++) {
          const [x,py] = this.renderer.iso(track+.84,y+.33+pane*.61);
          this.context.fillStyle = '#384b51';
          this.context.fillRect(x-4,py-21,8,5);
        }
      }
    }
    const map = STATION_MAP;
    if (station.crossingCount) {
      const c = this.context;
      const points = [map.platforms[station.departure.platform === 1 ? 2 : 1],map.junction,map.platforms[station.departure.platform]];
      c.beginPath();
      points.forEach((point,index) => {
        const [x,y] = this.renderer.iso(point.x,point.y);
        if (index) c.lineTo(x,y);
        else c.moveTo(x,y);
      });
      c.setLineDash([6,4]);
      c.lineWidth = 2;
      c.strokeStyle = '#fff2b2';
      c.stroke();
      c.setLineDash([]);
    }
    for (const passenger of station.passengers) {
      const step = Math.min(STATION_WALK_SECONDS,Math.max(0,time-passenger.entered));
      const firstLeg = step < 1;
      const end = map.platforms[passenger.platform];
      const queue = {x:end.x+(passenger.place%2)*.20,y:end.y+Math.floor(passenger.place/2)*.35};
      const queueSlot = passenger.holding ?? passenger.releasedFrom;
      const waitingPoint = queueSlot === undefined ? map[passenger.board] : {
        x:map.entrance.x - .27 + (queueSlot%2)*.34,
        y:map.entrance.y + 1.20 + Math.floor(queueSlot/2)*.33
      };
      const start = firstLeg ? waitingPoint : map.junction;
      const target = firstLeg ? map.junction : queue;
      const portion = firstLeg ? step : (step-1)/(STATION_WALK_SECONDS-1);
      let point = {x:start.x+(target.x-start.x)*portion,y:start.y+(target.y-start.y)*portion};
      if (passenger.holding !== undefined) point = waitingPoint;
      const crossing = passenger.crossing;
      if (crossing) {
        const progress = Math.min(1,Math.max(0,(time-crossing.started)/RECALL_SECONDS));
        const platform = map.platforms[station.departure.platform];
        const destination = {x:platform.x+(crossing.place%2)*.20,y:platform.y+Math.floor(crossing.place/2)*.35};
        const from = progress < .5 ? queue : map.junction;
        const to = progress < .5 ? map.junction : destination;
        const factor = progress < .5 ? progress*2 : progress*2-1;
        point = {x:from.x+(to.x-from.x)*factor,y:from.y+(to.y-from.y)*factor};
      }
      const [x,y] = this.renderer.iso(point.x,point.y);
      const stride = (passenger.holding === undefined && !passenger.reached) || crossing ? Math.round(Math.sin(time*20)) : 0;
      this.renderer.drawVisitor(Math.round(x),Math.round(y)+stride,0,0,passenger.board === 'entrance' ? '#d08166' : '#6ca5af');
    }
    for (const platform of [1,2] as const) {
      const active = platform === station.departure.platform;
      const waiting = !active && station.wrongQueue;
      this.label(map.platforms[platform],'Platform ' + platform + (waiting ? ' · ' + waiting + ' waiting' : ''),active,35);
    }
    c.restore();
  }
}
