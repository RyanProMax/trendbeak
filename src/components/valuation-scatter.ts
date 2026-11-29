import { init, use, type ComposeOption } from 'echarts/core';
import { ScatterChart, type ScatterSeriesOption } from 'echarts/charts';
import { GridComponent, MarkAreaComponent, TooltipComponent, type GridComponentOption, type MarkAreaComponentOption, type TooltipComponentOption } from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';
import glyphs from './valuation-icon-shapes';
import { placeValuationLabels } from './valuation-label-layout';

use([ScatterChart, GridComponent, MarkAreaComponent, TooltipComponent, LabelLayout, SVGRenderer]);

type Option = ComposeOption<ScatterSeriesOption | GridComponentOption | MarkAreaComponentOption | TooltipComponentOption>;
export type ValuationPoint = { code: string; name: string; pb: number; ps: number; pbLabel: string; psLabel: string; low: boolean };
const iconForCode: Record<string, keyof typeof glyphs> = {
  HSI: 'MapPin', HSTECH: 'Globe', '000016': 'Building2', '000300': 'TrendingUp', '000688': 'CircuitBoard',
  '000852': 'Grid2X2', '000905': 'Layers', '000906': 'ChartNoAxesColumnIncreasing', '000922': 'Coins',
  '399001': 'Factory', '399005': 'Building2', '399006': 'Rocket', SOX: 'CircuitBoard', STXWSML: 'Layers', NDX: 'CircuitBoard',
};
function symbol(code: string, stroke: string, fill: string, rim: string) {
  const glyph = glyphs[iconForCode[code] ?? 'ChartNoAxesColumnIncreasing'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="${fill}" stroke="${rim}"/><g transform="translate(6 6) scale(.67)" fill="none" stroke="${stroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
  return 'image://data:image/svg+xml,' + encodeURIComponent(svg);
}
function css(host: HTMLElement) {
  const style = getComputedStyle(host);
  const read = (name: string) => style.getPropertyValue('--' + name).trim();
  return { ink:read('ink'), muted:read('muted'), line:read('line'), surface:read('surface-raised'), green:read('green'), red:read('red'), focus:read('accent'), font:style.fontFamily };
}
function option(host: HTMLElement, points: ValuationPoint[], c:ReturnType<typeof css>, data:ScatterSeriesOption['data']): Option {
  const narrow = host.clientWidth < 510;
  const axis = { type:'value' as const, min:0,max:100,interval:25, axisLine:{ show:false }, axisTick:{show:false},
    axisLabel:{color:c.muted, fontSize:11, margin:12, formatter:'{value}%' },
    splitLine:{show:true, lineStyle:{color:c.line, opacity:.56}},
  };
  return {
    animation:false,
    textStyle:{ fontFamily:c.font },
    grid:{left:45,right:narrow ? 21 : 36,top:24,bottom:46},
    xAxis:{...axis,name:'市净率（PB）',nameLocation:'middle',nameGap:33,nameTextStyle:{color:c.muted,fontSize:12}},
    yAxis:axis,
    tooltip:{trigger:'item',renderMode:'richText',confine:true,padding:[8,12],backgroundColor:c.surface,borderColor:c.line,borderWidth:1,
      textStyle:{color:c.ink,fontSize:12}, formatter:(params) => {
        if (Array.isArray(params)) return '';
        const p = points[params.dataIndex];
        return p ? `${p.name}\nPB ${p.pbLabel}\nPS ${p.psLabel}` : '';
      }},
    series:[{
      type:'scatter',clip:false,symbolSize:narrow?22:28,
      itemStyle:{opacity:1},
      label:{show:false, formatter:'{b}',fontSize:narrow?11:12,fontWeight:500,color:c.ink,
        textBorderColor:c.surface,textBorderWidth:2,distance:narrow?5:8},
      labelLine:{show:false},
      labelLayout:{hideOverlap:true},
      emphasis:{scale:false},
      markArea:{silent:true,label:{show:false},tooltip:{show:false},data:[
        [{xAxis:0,yAxis:0,itemStyle:{color:c.green,opacity:.08}},{xAxis:100,yAxis:20}],
        [{xAxis:0,yAxis:80,itemStyle:{color:c.red,opacity:.08}},{xAxis:100,yAxis:100}],
      ]},
      data,
    }],
  };
}

export function mountValuationScatter(host: HTMLElement) {
  const chart = init(host, undefined, {renderer:'svg'});
  const measure = document.createElement('canvas').getContext('2d');
  let points: ValuationPoint[] = [], selected: string | null = null;
  function select(next: string | null, showTip = false) {
    chart.dispatchAction({type:'downplay',seriesIndex:0});
    chart.dispatchAction({type:'hideTip'});
    const dataIndex = points.findIndex(p=>p.code===next);
    if (dataIndex >= 0) {
      chart.dispatchAction({type:'highlight',seriesIndex:0,dataIndex});
      if (showTip) chart.dispatchAction({type:'showTip',seriesIndex:0,dataIndex});
    }
    selected = next;
  }
  const paint = () => {
    if (host.clientWidth < 1 || !points.length) return;
    const c=css(host), data=points.map(p=>({id:p.code,name:p.name,value:[p.pb,p.ps],
      symbol:symbol(p.code,p.low?c.green:c.ink,c.surface,p.low?c.green:c.line),
      label:{color:p.low?c.green:c.ink},
    }));
    chart.setOption(option(host,points,c,data),{notMerge:true});
    const narrow=host.clientWidth<510, size=narrow?11:12;
    if(measure) measure.font=`500 ${size}px ${getComputedStyle(host).fontFamily}`;
    const origin=chart.convertToPixel({gridIndex:0},[0,0]);
    const anchors=points.map(p=>{
      const [x,y]=chart.convertToPixel({gridIndex:0},[p.pb,p.ps]);
      return {x,y,width:Math.ceil(measure?.measureText(p.name).width ?? p.name.length*size)+6};
    });
    const left=Math.round(origin[0]-3);
    const labels=placeValuationLabels(anchors,{
      x:left,y:1,width:host.clientWidth-left-3,height:Math.floor(origin[1])+1,
    },narrow?13:16,size+6);
    chart.setOption({series:[{
      label:{show:true},
      labelLayout:({dataIndex})=>{
        const label=dataIndex===undefined?undefined:labels[dataIndex];
        return label ? {x:label.x+2,y:label.y+2,align:'left',verticalAlign:'top',hideOverlap:true} : {hideOverlap:true};
      },
      data:data.map((datum,i)=>({...datum,label:{...datum.label,show:!!labels[i]}})),
    }]} as Option);
    select(selected);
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
    dispose() { resize.disconnect(); theme.disconnect(); chart.dispose(); },
  };
}
