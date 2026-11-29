export async function auditColors(page,root='body'){
 return page.locator(root).evaluate(container=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const rgba=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];};
  const lum=rgb=>rgb.slice(0,3).map(c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0),ratio=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const selectors=['.market-switch>span','.calendar-heading h2','.global-selected-date','.instrument-name','.quote','.quote-change','.calendar-months span','.calendar-weekdays span','.heat-legend .down','.heat-legend .up','.signals-heading h2','.chart-legend button','.chart-axis-head span','.chart-tick','.chart-active-date','.chart-readout .readout-label','.chart-readout .readout-value','.emotion-end','.index-end','.navigator-caption time','.radar-axis>span','.radar-axis small','.radar-axis em','.radar-axis .radar-value','.radar-tick','.radar-explanation-title strong','.radar-explanation-title b','.radar-explanation .radar-state','.radar-explanation p','.radar-explanation>small'];
  const failures=[],samples=[];for(const selector of selectors)for(const e of [...container.querySelectorAll(selector)].slice(0,3)){
   const box=e.getBoundingClientRect(),s=getComputedStyle(e);if(!box.width||!box.height||s.display==='none'||s.visibility==='hidden'||!e.textContent.trim())continue;
   let bg=rgba(getComputedStyle(document.documentElement).backgroundColor);for(let p=e;p;p=p.parentElement){const c=rgba(getComputedStyle(p).backgroundColor);if(c[3]===255){bg=c;break;}}
   const fg=rgba(e instanceof SVGElement?s.fill:s.color);const brightness=/brightness\(([\d.]+)\)/.exec(s.filter);if(brightness)for(let i=0;i<3;i++)fg[i]=Math.min(255,fg[i]*Number(brightness[1]));
   const size=parseFloat(s.fontSize),large=size>=24||size>=18.66&&Number(s.fontWeight)>=600,min=large?3:4.5,r=ratio(fg,bg),sample={selector,text:e.textContent.trim().slice(0,25),ratio:Math.round(r*100)/100,min,color:s.color,fill:s.fill,background:bg.slice(0,3)};samples.push(sample);if(r+.02<min)failures.push(sample);
  }
  return{samples,failures,minRatio:Math.min(...samples.map(s=>s.ratio))};
 });
}
export async function auditTheme(page,scheme,market){
 const colors=await auditColors(page),surfaces=await page.evaluate(()=>{const css=e=>{const s=getComputedStyle(e);return{background:s.backgroundColor,color:s.color,borderTop:s.borderTopWidth,borderBottom:s.borderBottomWidth};};return{root:css(document.documentElement),header:css(document.querySelector('.market-switch')),range:css(document.querySelector('.navigator-preview')),separators:['.annual-calendar','.market-signals','.index-valuations'].flatMap(s=>[...document.querySelectorAll(s)].map(e=>({selector:s,...css(e)}))),visibleGridLevels:[...document.querySelectorAll('.radar-grid')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.level),theme:getComputedStyle(document.documentElement).colorScheme};});
 const failures=colors.failures.map(f=>({scheme,market,...f}));for(const s of surfaces.separators)if(s.borderTop!=='0px'||s.borderBottom!=='0px')failures.push({scheme,market,separator:s});if(surfaces.theme!==scheme)failures.push({scheme,market,theme:surfaces.theme});
 return{failures,summary:{scheme,market,textSamples:colors.samples.length,minTextRatio:colors.minRatio,surfaces},samples:colors.samples};
}
