export type LabelAnchor = { x:number; y:number; width:number };
export type LabelBox = { x:number; y:number; width:number; height:number };

const collides = (a: LabelBox, b: LabelBox) =>
  a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height;

function distanceToBox(x:number,y:number,box:LabelBox) {
  return Math.hypot(Math.max(box.x-x,x-box.x-box.width,0),Math.max(box.y-y,y-box.y-box.height,0));
}

/** Place only labels: ECharts owns every marker coordinate. */
export function placeValuationLabels(anchors:LabelAnchor[],bounds:LabelBox,radius:number,lineHeight:number,reserved:LabelBox[] = []) {
  const iconBounds = anchors.map(({x,y})=>({x:x-radius,y:y-radius,width:2*radius,height:2*radius}));
  const offsets = [[1,0],[0,-1],[0,1],[-1,0],[1,-1],[1,1],[-1,-1],[-1,1]];
  const edgeX = bounds.x+bounds.width, edgeY = bounds.y+bounds.height;
  const items = anchors.map((point,index)=>{
    const {x,y,width}=point, height=lineHeight, candidates:{box:LabelBox;cost:number}[]=[];
    const seen=new Set<string>();
    for (const gap of [0,3,8,14,22,32,44]) for (const [dx,dy] of offsets) for (const shift of (dx && dy ? [0] : [0,-6,6,-12,12])) {
      const left=Math.round(Math.max(bounds.x,Math.min(edgeX-width,
        x+(dx===0 ? -width/2+shift : dx*(radius+gap)-(dx<0?width:0)))));
      const top=Math.round(Math.max(bounds.y,Math.min(edgeY-height,
        y+(dy===0 ? -height/2+shift : dy*(radius+gap)-(dy<0?height:0)))));
      const box={x:left,y:top,width,height},key=left+':'+top;
      if (seen.has(key) || left+width>edgeX || top+height>edgeY || iconBounds.some(icon=>collides(icon,box)) || reserved.some(area=>collides(area,box))) continue;
      seen.add(key);
      const own=distanceToBox(x,y,box);
      // A label must hug its own marker more closely than any other marker.
      if (anchors.some((p,i)=>i!==index && distanceToBox(p.x,p.y,box)<own+2)) continue;
      candidates.push({box,cost:own+Math.abs(shift)*.2+Math.abs(dy)*2+(dx<0?1:0)});
    }
    return {index,candidates:candidates.sort((a,b)=>a.cost-b.cost)};
  }).sort((a,b)=>a.candidates.length-b.candidates.length || a.index-b.index);

  type Arrangement={cost:number;labels:(LabelBox|undefined)[];occupied:LabelBox[]};
  let beam:Arrangement[]=[{cost:0,labels:[],occupied:[]}];
  for(const {index,candidates} of items){
    const next:Arrangement[]=[];
    for(const state of beam) {
      for(const {box,cost} of candidates) {
        if(state.occupied.some(r=>collides(r,box))) continue;
        const labels=state.labels.slice();labels[index]=box;
        next.push({cost:state.cost+cost,labels,occupied:[...state.occupied,box]});
      }
      next.push({...state,cost:state.cost+10000});
    }
    beam=next.sort((a,b)=>a.cost-b.cost).slice(0,32);
  }
  return anchors.map((_,i)=>beam[0]?.labels[i]);
}
