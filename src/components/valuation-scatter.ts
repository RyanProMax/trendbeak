import { format, init, use, type ComposeOption } from 'echarts/core';
import { ScatterChart, type ScatterSeriesOption } from 'echarts/charts';
import { GridComponent, MarkAreaComponent, TooltipComponent, type GridComponentOption, type MarkAreaComponentOption, type TooltipComponentOption } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import glyphs from './valuation-icon-shapes';
import { placeValuationLabels, type LabelBox } from './valuation-label-layout';

use([ScatterChart, GridComponent, MarkAreaComponent, TooltipComponent, SVGRenderer]);

type Option = ComposeOption<ScatterSeriesOption | GridComponentOption | MarkAreaComponentOption | TooltipComponentOption>;
export type ValuationPoint = { code: string; name: string; pb: number; ps: number; pbLabel: string; psLabel: string };
const LOW = 20, HIGH = 80;

type Marker = {code:string; node:HTMLDivElement; x:number; y:number; radius:number; bounds:LabelBox; label?:LabelBox};
const contains = (box: LabelBox, x: number, y: number) =>
  x >= box.x && x <= box.x+box.width && y >= box.y && y <= box.y+box.height;
const iconForCode: Record<string, keyof typeof glyphs> = {
  HSI: 'MapPin', HSTECH: 'Globe', '000016': 'Building2', '000300': 'TrendingUp', '000688': 'CircuitBoard',
  '000852': 'Grid2X2', '000905': 'Layers', '000906': 'ChartNoAxesColumnIncreasing', '000922': 'Coins',
  '399001': 'Factory', '399005': 'Building2', '399006': 'Rocket', SOX: 'CircuitBoard', STXWSML: 'Layers', NDX: 'CircuitBoard',
};
function symbol(code: string, stroke: string, fill: string, rim: string) {
  const glyph = glyphs[iconForCode[code] ?? 'ChartNoAxesColumnIncreasing'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="${fill}" stroke="${rim}"/><g transform="translate(6 6) scale(.67)" fill="none" stroke="${stroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function css(host: HTMLElement) {
  const style = getComputedStyle(host);
  const read = (name: string) => style.getPropertyValue('--' + name).trim();
  return { ink:read('ink'), muted:read('muted'), line:read('line'), surface:read('surface-raised'), green:read('green'), red:read('red'), font:style.fontFamily };
}
function option(host: HTMLElement, points: ValuationPoint[], c:ReturnType<typeof css>): Option {
  const narrow = host.clientWidth < 510;
  const axis = { type:'value' as const, min:0,max:100,interval:25, axisLine:{ show:false }, axisTick:{show:false},
    axisLabel:{color:c.muted, fontSize:11, margin:12, formatter:'{value}%' },
    splitLine:{show:true, lineStyle:{color:c.line, opacity:.56}},
  };
  return {
    animation:false,
    textStyle:{ fontFamily:c.font },
    grid:{left:45,right:narrow ? 21 : 36,top:24,bottom:46},
    xAxis:{...axis,axisLabel:{...axis.axisLabel,margin:18},name:'市净率（PB）',nameLocation:'middle',nameGap:37,nameTextStyle:{color:c.muted,fontSize:12}},
    yAxis:axis,
    tooltip:{trigger:'item',triggerOn:'none',renderMode:'html',className:'valuation-tooltip',enterable:false,confine:true,transitionDuration:0,padding:[8,12],backgroundColor:c.surface,borderColor:c.line,borderWidth:1,
      extraCssText:'z-index:2;',textStyle:{color:c.ink,fontSize:12,fontFamily:c.font}, formatter:(params) => {
        if (Array.isArray(params)) return '';
        const p = points[params.dataIndex];
        return p ? [p.name, `PB ${p.pbLabel}`, `PS ${p.psLabel}`].map(format.encodeHTML).join('<br>') : '';
      }},
    series:[{
      type:'scatter',clip:false,symbol:'circle',symbolSize:narrow?22:28,
      itemStyle:{opacity:0},
      emphasis:{disabled:true},
      markArea:{silent:true,label:{show:false},tooltip:{show:false},data:[
        [{xAxis:0,yAxis:0,itemStyle:{color:c.green,opacity:.08}},{xAxis:LOW,yAxis:LOW}],
        [{xAxis:HIGH,yAxis:HIGH,itemStyle:{color:c.red,opacity:.08}},{xAxis:100,yAxis:100}],
      ]},
      data:points.map(p=>({id:p.code,name:p.name,value:[p.pb,p.ps]})),
    }],
  };
}

export function mountValuationScatter(host: HTMLElement) {
  const chart = init(host, undefined, {renderer:'svg'});
  const overlay = document.createElement('div');
  overlay.className = 'valuation-markers';
  overlay.setAttribute('aria-hidden', 'true');
  host.appendChild(overlay);
  const measure = document.createElement('canvas').getContext('2d');
  let points: ValuationPoint[] = [];
  function select(next: string | null, showTip = false) {
    chart.dispatchAction({type:'hideTip'});
    const dataIndex = points.findIndex(p=>p.code===next);
    if (showTip && dataIndex >= 0) chart.dispatchAction({type:'showTip',seriesIndex:0,dataIndex});
  }
  let markers: Marker[] = [], hovered: Marker | undefined;
  function hit(event: MouseEvent, keepGap = false) {
    const rect=overlay.getBoundingClientRect(), x=event.clientX-rect.left, y=event.clientY-rect.top;
    const label=markers.find(marker=>marker.label && contains(marker.label,x,y));
    if (label) return label;
    // Dense points can overlap. Pick the closest center rather than DOM stacking order.
    let closest: Marker | undefined, distance=Infinity;
    for (const marker of markers) {
      const d=Math.hypot(marker.x-x,marker.y-y);
      if (d <= marker.radius && d < distance) { closest=marker; distance=d; }
    }
    return closest ?? (keepGap && hovered && contains(hovered.bounds,x,y) ? hovered : undefined);
  }
  function hover(next: Marker | undefined) {
    if (hovered === next) return;
    hovered?.node.removeAttribute('data-hovered');
    hovered=next;
    hovered?.node.setAttribute('data-hovered','');
    overlay.toggleAttribute('data-hovering',!!hovered);
    select(hovered?.code ?? null,true);
  }
  overlay.onpointermove=event=>{
    if(event.pointerType==='mouse' || event.pointerType==='pen') hover(hit(event,true));
  };
  overlay.onpointerleave=()=>hover(undefined);
  overlay.onclick=event=>select(hit(event,true)?.code ?? null,true);
  const paint = () => {
    if (host.clientWidth < 1 || !points.length) return;
    const c=css(host);
    chart.setOption(option(host,points,c),{notMerge:true});
    const narrow=host.clientWidth<510, size=narrow?11:12;
    if(measure) measure.font=`500 ${size}px ${getComputedStyle(host).fontFamily}`;
    const origin=chart.convertToPixel({gridIndex:0},[0,0]);
    const anchors=points.map(p=>{
      const [x,y]=chart.convertToPixel({gridIndex:0},[p.pb,p.ps]);
      return {x,y,width:Math.ceil(measure?.measureText(p.name).width ?? p.name.length*size)+6};
    });
    const ticks=[0,25,50,75,100].map(value=>{
      const [,y]=chart.convertToPixel({gridIndex:0},[0,value]);
      return {x:0,y:y-8,width:origin[0]-8,height:16};
    });
    const labels=placeValuationLabels(anchors,{
      x:3,y:1,width:host.clientWidth-6,height:Math.floor(origin[1])+13,
    },narrow?13:16,size+6,ticks);
    const diameter = narrow ? 22 : 28, radius = diameter/2;
    hovered=undefined;
    overlay.removeAttribute('data-hovering');
    markers=points.map((point,index)=>{
      const {x,y}=anchors[index], label=labels[index];
      const left=Math.min(x-radius,label?.x ?? Infinity), top=Math.min(y-radius,label?.y ?? Infinity);
      const right=Math.max(x+radius,label ? label.x+label.width : -Infinity);
      const bottom=Math.max(y+radius,label ? label.y+label.height : -Infinity);
      const marker=document.createElement('div'), visual=document.createElement('div');
      marker.className='valuation-marker';
      visual.className='valuation-marker-visual';
      Object.assign(marker.style,{left:`${left}px`,top:`${top}px`,width:`${right-left}px`,height:`${bottom-top}px`});
      visual.style.transformOrigin=`${x-left}px ${y-top}px`;
      const accent=point.pb < LOW && point.ps < LOW ? c.green
        : point.pb > HIGH && point.ps > HIGH ? c.red : undefined;
      const ink=accent ?? c.ink, icon=document.createElement('img');
      icon.alt='';
      icon.draggable=false;
      icon.src=symbol(point.code,ink,c.surface,accent ?? c.line);
      Object.assign(icon.style,{left:`${x-radius-left}px`,top:`${y-radius-top}px`,width:`${diameter}px`,height:`${diameter}px`});
      visual.appendChild(icon);
      if(label){
        const name=document.createElement('span');
        name.textContent=point.name;
        Object.assign(name.style,{left:`${label.x+2-left}px`,top:`${label.y+2-top}px`,color:ink,fontSize:`${size}px`});
        visual.appendChild(name);
      }
      marker.appendChild(visual);
      return {code:point.code,node:marker,x,y,radius,bounds:{x:left,y:top,width:right-left,height:bottom-top},label};
    });
    overlay.replaceChildren(...markers.map(marker=>marker.node));
    select(null);
  };
  let width = host.clientWidth, height = host.clientHeight;
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth) return;
    const changedSize = width !== host.clientWidth || height !== host.clientHeight;
    width = host.clientWidth;
    height = host.clientHeight;
    if (changedSize) { chart.resize(); paint(); }
  });
  resize.observe(host);
  const theme = new MutationObserver(paint);
  theme.observe(document.documentElement, {attributes:true,attributeFilter:['data-theme']});
  return {
    update(next: ValuationPoint[]) { points=next; paint(); },
    select,
    dispose() { resize.disconnect(); theme.disconnect(); overlay.remove(); chart.dispose(); },
  };
}
