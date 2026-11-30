import test from 'node:test';
import assert from 'node:assert/strict';
import { placeValuationLabels } from '../src/components/valuation-label-layout.ts';

const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
const gap=(p,b)=>Math.hypot(Math.max(b.x-p.x,p.x-b.x-b.width,0),Math.max(b.y-p.y,p.y-b.y-b.height,0));
const latest=[[24.9176,78.9539,46],[61.7998,100,42],[15.3624,15.4036,48],
  [63.2825,96.0873,48],[33.2317,31.0569,26],[.3846,.3846,48],[29.8394,71.7257,43],
  [8.4432,14.3328,48],[4.7776,10.5848,42]];
const dense=[[21.12,76.87,46],[46.52,66.92,43],[61.59,100,42],[9.99,11.44,48],
  [7.37,1.35,35],[65.48,96.91,48],[60.69,66.36,32],[32.64,30.87,26],
  [0,0,48],[23.56,68.53,43],[3.87,9.47,48],[2.92,8.27,42]];

for(const [description,series] of [['latest',latest],['historical',dense]]) for(const width of [300,850]) {
  test(`${description} labels keep markers and other labels clear at ${width}px`,()=>{
    const anchors=series.map(([pb,ps,labelWidth])=>({x:45+width*pb/100,y:24+250*(1-ps/100),width:labelWidth}));
    const radius=width<400?13:16,bounds={x:3,y:1,width:width+59,height:286};
    const ticks=[0,25,50,75,100].map(p=>({x:0,y:24+250*(1-p/100)-8,width:37,height:16}));
    const labels=placeValuationLabels(anchors,bounds,radius,17,ticks);
    assert.deepEqual(placeValuationLabels(anchors,bounds,radius,17,ticks),labels);
    assert.ok(labels.filter(Boolean).length>=anchors.length-3);
    if (description==='latest') {
      assert.ok(labels[5],'恒生科技 must remain labeled next to its own icon');
      if(width===850) assert.equal(labels.filter(Boolean).length,anchors.length);
    }
    const forbidden=anchors.map(({x,y})=>({x:x-radius,y:y-radius,width:radius*2,height:radius*2}));
    for (let i=0;i<labels.length;i++){
      const a=labels[i];
      if(!a) continue;
      assert.ok(anchors.every((p,j)=>i===j||gap(p,a)>=gap(anchors[i],a)+2));
      assert.ok(a.x>=bounds.x && a.x+a.width<=bounds.x+bounds.width);
      assert.ok(a.y>=bounds.y && a.y+a.height<=bounds.y+bounds.height);
      assert.ok([...forbidden,...ticks].every(b=>!b||!overlap(a,b)));
      assert.ok(labels.slice(0,i).every(b=>!b||!overlap(a,b)));
    }
  });
}
test('an unplaceable label does not produce invalid coordinates',()=>{
  assert.deepEqual(placeValuationLabels([{x:10,y:10,width:200}],{x:0,y:0,width:30,height:30},12,17),[undefined]);
});
