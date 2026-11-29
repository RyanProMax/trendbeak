import assert from 'node:assert/strict'; import test from 'node:test'; import { createServer } from 'vite'; import { JSDOM } from 'jsdom'; import React, { act } from 'react'; import { createRoot } from 'react-dom/client';
test('US date changes abort, ignore late responses and distinguish absent history from read failures', async () => {
  const vite = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false } });
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test/' });
  const keys = ['window', 'document', 'fetch', 'IS_REACT_ACT_ENVIRONMENT', 'Element', 'HTMLElement', 'Node'], saved = Object.fromEntries(keys.map(k => [k, globalThis[k]]));
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  for (const k of ['Element', 'HTMLElement', 'Node']) globalThis[k] = dom.window[k];
  const requests = []; globalThis.fetch = (url, options) => new Promise(resolve => requests.push({ url, options, resolve })); let root;
  try {
    const Component = (await vite.ssrLoadModule('/src/components/USThemeValuations.tsx')).default;
    root = createRoot(document.querySelector('#root'));
    const render = async date => act(async () => root.render(React.createElement(Component, { date })));
    const tick = () => act(async () => new Promise(r => setTimeout(r, 170)));
    await render('2026-11-04'); await tick(); await render('2026-11-05'); await tick();
    assert.equal(requests[0].options.signal.aborted, true);
    const row = { name: '半导体', code: 'SOX', date: '2026-11-05', availableDate: '2026-11-05', pb: { value: 12.5, percentile: 25, from: '2026-01-02', through: '2026-11-04', samples: 200 }, ps: { value: 3.4, percentile: 35, from: '2026-01-02', through: '2026-11-04', samples: 200 } };
    await act(async () => requests[1].resolve(Response.json({ data: { date: '2026-11-05', rows: [row, { ...row, code: 'STXWSML', name: '存储', pb: { ...row.pb, value: 765.43, percentile: 99 } }, { ...row, code: 'CPQ', name: '云计算', pb: { value: 12.34, percentile: null, samples: 0 } }] } })));
    const label = () => document.querySelector('.valuation-map-plot')?.getAttribute('aria-label') ?? '';
    const status = () => document.querySelector('.valuation-status')?.textContent;
    assert.match(label(), /半导体，PB 12\.50× \(25\.0%\)，PS 3\.40× \(35\.0%\)/);
    assert.doesNotMatch(label(), /存储|云计算/);
    assert(requests[1].url.endsWith('&rights=2026-11-10'));
    await act(async () => requests[0].resolve(Response.json({ data: { date: '2026-11-04', rows: [] } })));
    assert.match(label(), /半导体，PB 12\.50× \(25\.0%\)，PS 3\.40× \(35\.0%\)/);
    assert.match(requests[0].url, /\/api\/valuations\/US\/themes\?/);
    await render('2026-11-03'); assert.equal(label(), ''); await tick();
    await act(async () => requests[2].resolve(Response.json({ data: { date: '2026-11-03', rows: [] } })));
    assert.equal(status(), '—');
    await render('2026-11-02'); await tick();
    await act(async () => requests[3].resolve(Response.json({}, { status: 503 })));
    assert.equal(status(), '估值数据暂不可用');
    assert.equal(label(), '');
    await render('2026-11-05'); await tick(); assert.equal(requests.length, 4);
    assert.match(label(), /半导体，PB 12\.50× \(25\.0%\)，PS 3\.40× \(35\.0%\)/);
    assert.equal(document.querySelector('.index-valuations table, .valuation-map-key, .valuation-map-details'),null);
  } finally { if (root) await act(async () => root.unmount()); for (const key of keys) globalThis[key] = saved[key]; dom.window.close(); await vite.close(); }
});

test('new renderer masks held rows already present in loaded state, without hiding allowed rows', async () => {
  const selected='2026-09-30',row=(code,name,value)=>({code,name,date:selected,pb:{value,percentile:22,samples:100,from:'2026-04-01',through:'2026-09-29'},ps:{value:2,percentile:33,samples:100,from:'2026-04-01',through:'2026-09-29'}});
  const prior={date:selected,rows:[row('STXWSML','存储',765.43),row('CPQ','云计算',12.34)],error:false,expires:Date.now()+300000};
  let injected=false;
  // Test-only initialization seam: production component code is otherwise unchanged.
  const vite=await createServer({configFile:false,appType:'custom',plugins:[{name:'loaded-state-test-only',enforce:'pre',transform(code,id){if(!id.endsWith('/src/components/USThemeValuations.tsx'))return;const needle='useState<Result | null>(null)';assert(code.includes(needle));injected=true;return code.replace(needle,`useState<Result | null>(${JSON.stringify(prior)})`);}}],server:{middlewareMode:true,hmr:false,ws:false}});
  const dom=new JSDOM('<div id="root"></div>',{url:'https://test/'}),keys=['window','document','fetch','IS_REACT_ACT_ENVIRONMENT','Element','HTMLElement','Node'],saved=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));let root;
  try{globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;for(const k of ['Element','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.fetch=async()=>Response.json({data:{date:selected,rows:prior.rows}});
    const Component=(await vite.ssrLoadModule('/src/components/USThemeValuations.tsx')).default;root=createRoot(document.querySelector('#root'));await act(async()=>root.render(React.createElement(Component,{date:selected})));assert(injected);
    const check=()=>{const label=document.querySelector('.valuation-map-plot').getAttribute('aria-label');assert.match(label,/云计算，PB 12\.34× \(22\.0%\)，PS 2\.00× \(33\.0%\)/);assert.doesNotMatch(label,/存储|765.43/);};check();await act(async()=>new Promise(r=>setTimeout(r,180)));check();
  }finally{if(root)await act(async()=>root.unmount());for(const k of keys)globalThis[k]=saved[k];dom.window.close();await vite.close();}
});

test('raw-only US holdings estimate does not become a scatter point', async () => {
  const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,hmr:false,ws:false}}),dom=new JSDOM('<div id="root"></div>',{url:'https://test/'});
  const keys=['window','document','fetch','IS_REACT_ACT_ENVIRONMENT','Element','HTMLElement','Node'],saved=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));let root;
  const estimate={code:'DRAM',seriesId:'S000102337',methodVersion:'dram-conditional-equity-risk-v2.0.0-ncsrs-fed-reference',sourceVersion:'DRAM_20260630_NCSRS_000113322826012187_FED_H10_20260706_v1',economicDate:'2026-06-30',priceDate:'2026-06-30',holdingsKnownAt:'2026-09-03',assumptions:{swapCoefficient:1,items:[{code:'conditional_trs_notional',scope:'fund'},{code:'fund_reported_marks',scope:'fund'},{code:'retrospective_date_only',scope:'fund'},{code:'shares_carried',scope:'issuer',issuerIsin:'US5951121038',issuerName:'Micron Technology'},{code:'fiscal_period_mismatch',scope:'issuer',issuerIsin:'US5951121038',issuerName:'Micron Technology'}]},metrics:{pb:{complete:true,value:4.25,knownAt:'2026-09-03'},ps:{complete:false,value:null,knownAt:null}}};
  try{
    globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;for(const k of ['Element','HTMLElement','Node'])globalThis[k]=dom.window[k];
    globalThis.fetch=async url=>{const date=new URL(url,'https://test').searchParams.get('date');return Response.json({data:{date,rows:[],estimates:date<'2026-09-03'?[]:[estimate]}});};
    const Component=(await vite.ssrLoadModule('/src/components/USThemeValuations.tsx')).default;root=createRoot(document.querySelector('#root'));
    const render=async date=>{await act(async()=>root.render(React.createElement(Component,{date})));await act(async()=>new Promise(r=>setTimeout(r,180)));};
    await render('2026-11-06');
    const unplotted=()=>{ assert.equal(document.querySelector('.valuation-map-plot, .index-valuations table'),null);assert.equal(document.querySelector('.valuation-status').textContent,'—');assert.doesNotMatch(document.body.textContent,/DRAM|4.25倍|STXWSML/); };
    unplotted();
    await render('2026-09-02'); unplotted();
    await render('2026-11-06'); unplotted();
  }finally{if(root)await act(async()=>root.unmount());for(const k of keys)globalThis[k]=saved[k];dom.window.close();await vite.close();}
});
