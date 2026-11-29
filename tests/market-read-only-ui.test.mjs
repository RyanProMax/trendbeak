import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
test('dashboard navigation reads snapshots without timer or visibility polling',()=>{
 const source=readFileSync('src/App.tsx','utf8');
 assert.doesNotMatch(source,/setInterval\(|visibilitychange|boundedRefresh/);
 assert.match(source,/fetchQuote\(/);assert.match(source,/load\(market\)/);
});
