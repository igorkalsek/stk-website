import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const data=JSON.parse(readFileSync(new URL('../src/data/year-in-numbers-2026.json',import.meta.url)));
test('2026 published snapshot balances across all 12 regions and categories',()=>{
  assert.equal(data.asOf,'2026-12-31');
  assert.equal(Object.keys(data.regions).length,12);
  assert.equal(data.all.total,307);assert.equal(data.all.results,180);assert.equal(data.all.types.Trail,106);assert.equal(data.all.months[8],53);
  const scopes=Object.values(data.regions);
  for(const scope of [data.all,...scopes]){
    assert.equal(scope.months.length,12);
    assert.equal(scope.months.reduce((a,b)=>a+b,0),scope.total);
    assert.equal(Object.values(scope.types).reduce((a,b)=>a+b,0),scope.total);
    assert.ok(scope.results>=0&&scope.results<=scope.total);
  }
  assert.equal(scopes.reduce((a,b)=>a+b.total,0),data.all.total);
  assert.equal(scopes.reduce((a,b)=>a+b.results,0),data.all.results);
  data.all.months.forEach((v,i)=>assert.equal(scopes.reduce((a,b)=>a+b.months[i],0),v));
  Object.entries(data.all.types).forEach(([k,v])=>assert.equal(scopes.reduce((a,b)=>a+(b.types[k]??0),0),v));
});
