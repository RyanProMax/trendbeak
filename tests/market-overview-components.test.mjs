import assert from 'node:assert/strict';
import test, {before, after} from 'node:test';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
let vite, Valuations;
before(async()=>{vite=await createServer({configFile:false,logLevel:'silent',appType:'custom',server:{middlewareMode:true,hmr:false,ws:false}});Valuations=(await vite.ssrLoadModule('/src/components/IndexValuations.tsx')).default;});
after(async()=>vite?.close());
const date='2001-01-02', source={name:'布局测试来源',url:'https://example.invalid'};
test('production integrates prepared overview components without layout fixtures or a source-fetching browser',()=>{const client=readFileSync('dist/static/client.js','utf8');assert.ok(!client.includes('布局测试来源'));assert.ok(!client.includes('six-factor-trigger'));assert.ok(client.includes('valuation-map-plot'));assert.ok(!client.includes('个人效果验收'));assert.ok(!client.includes('已保存的真实观测'));assert.ok(!client.includes('index_valuation_percentile_'));assert.ok(!client.includes('historicalRank('));});
test('valuation selection masks stale metrics synchronously and reset restores exact observations',()=>{
 const rows=[{name:'测试指数',code:'TEST',date,pb:{value:1.23,percentile:22.3},ps:{value:2.34,percentile:33.4}}];
 const render=selected=>renderToStaticMarkup(React.createElement(Valuations,{rows,date:selected}));
 const historical=render('2001-01-01');assert.ok(historical.includes('正在读取估值数据'));assert.ok(historical.includes('2001年1月1日'));assert.ok(!historical.includes('22.3%'));assert.ok(!historical.includes('1.23倍'));
 assert.ok(render(date).includes('22.3%'));assert.ok(!render(date).includes('该日期暂无估值数据'));
});
