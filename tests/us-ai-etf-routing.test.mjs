import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';

test('AI subthemes replace broad ETF navigation without requesting ETF estimates',async()=>{
 const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,hmr:false,ws:false}}),dom=new JSDOM('<div id="root"></div>',{url:'https://test/'});
 const keys=['window','document','fetch','IS_REACT_ACT_ENVIRONMENT','Element','HTMLElement','Node'],saved=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true});for(const k of ['Element','HTMLElement','Node'])globalThis[k]=dom.window[k];
 const urls=[];globalThis.fetch=async url=>{urls.push(url);return Response.json({data:{date:new URL(url,'https://test/').searchParams.get('date'),rows:[]}});};let root;
 try{
  const Component=(await vite.ssrLoadModule('/src/components/USThemeValuations.tsx')).default;root=createRoot(document.querySelector('#root'));
  const render=async(date)=>{await act(async()=>root.render(React.createElement(Component,{date})));await act(async()=>new Promise(r=>setTimeout(r,180)));};
  await render('2026-11-09');
  assert.equal(document.querySelectorAll('.us-theme-valuations table,.valuation-groups,.valuation-map-key').length,0);
  assert.equal(document.querySelector('.valuation-status').textContent,'—');
  assert.equal(urls.length,1);
  await render('2026-11-06'); assert.equal(urls.length,2);
  await render('2026-11-09'); assert.equal(urls.length,2);
  assert(urls.every(u=>u.startsWith('/api/valuations/US/themes?')));
 }finally{if(root)await act(async()=>root.unmount());for(const key of keys)globalThis[key]=saved[key];dom.window.close();await vite.close();}
});

test('retired XLK endpoint is explicitly gone and never accesses the database',async()=>{
 const app=(await import('../dist/_worker.js')).default;
 const db={prepare(){throw Error('Retired endpoint must not read D1');}};
 const response=await app.request('https://test/api/valuations/US/reported-estimate',{}, {SENTIMENT_DB:db});
 assert.equal(response.status,410);assert.deepEqual(await response.json(),{data:null});
});
