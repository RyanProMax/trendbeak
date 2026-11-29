import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {launch,openPage,layout,out,base,visibleDates} from './signal-check-utils.mjs';
const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,hmr:false}}),Document=(await vite.ssrLoadModule('/src/App.tsx')).default;
const browser=await launch(),report=[];
try{
 for(const width of [1440,390]){
  const {page,context,initial,errors}=await openPage(browser,width),cn=initial.markets.CN.snapshot;
  const original=cn.fetchedAt,storedAt=cn.freshness.storedAt;
  await page.waitForFunction(()=>localStorage.getItem('trendbeak:last-good:v1'));
  let failed=true,fresh=null;
  await page.route('**/api/markets/CN*',route=>failed?route.fulfill({status:503,json:{error:'injected source failure',retryable:false}}):route.fulfill({json:{data:fresh}}));
  const failure=page.waitForResponse(r=>r.url().includes("/api/markets/CN")&&r.status()===503);
  await page.clock.install({time:Date.now()});await page.clock.fastForward(300001);
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await failure;await page.waitForFunction(()=>!document.querySelector('[data-market=CN]').hasAttribute('aria-busy'));
  const warning=page.locator('[data-market=CN] .snapshot-stale');assert.equal(await warning.count(),0);
  assert.equal(await page.locator('[data-market=CN] .quote-session time').getAttribute('datetime'),cn.asOf);
  assert.equal(await page.locator('[data-market=CN] .quote').innerText(),cn.price.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}));
  await layout(page,'stale retained');await page.screenshot({path:`${out}/${width}-stale-full.png`,fullPage:true});
  await page.locator('[data-market=CN]').screenshot({path:`${out}/${width}-stale-card.png`});
  const missing=structuredClone(initial);missing.markets.CN.snapshot=null;missing.markets.CN.error='行情暂不可用';missing.markets.CN.retryable=false;
  const html='<!DOCTYPE html>'+renderToString(React.createElement(Document,{data:missing}));
  await page.route(base+'/',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.reload({waitUntil:'networkidle'});await page.locator('[data-market=CN] .quote').waitFor();
  assert.equal((await page.locator('#trendbeak-data').textContent()).includes('"snapshot":null'),true);
  const range=await page.locator('.trend-range-control').evaluate(e=>({start:e.dataset.start,end:e.dataset.end}));
  assert.equal(await page.locator('[data-calendar-market=CN] rect[data-date]').count(),visibleDates(range.start,range.end).length);
  assert.equal(await warning.count(),0);
  await layout(page,'missing SSR restored');await page.screenshot({path:`${out}/${width}-cold-ssr-restored.png`,fullPage:true});
  assert.deepEqual(errors,[]);report.push({width,failedRefreshKeepsOriginalTime:original,cachedAt:storedAt,datedBackupRetainedWithoutWarning:true,missingSSRRestoresBrowserBackup:true});await context.close();
 }
 await writeFile(`${out}/fallback-browser-results.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();await vite.close();}
