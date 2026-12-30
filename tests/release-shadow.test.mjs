import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { prove, pathsFor, changeSet, replayPairs } from '../scripts/release-shadow.mjs';

const years = ['2026','2027'];
const now = Date.parse('2026-12-30T12:00:00Z'), at = new Date(now).toISOString();
const rows = years.flatMap((year,i) => Array.from({length:i ? 109 : 307},(_,n) =>
  [year,n+2,year+'-03-10','Tek Št. '+n,'Kraj','R'+String(n+1).padStart(6,'0')]));
const small = [rows[0],rows[1],rows.at(-1)];
const makeReceipt = data => {
  const profiles = data.flatMap(pathsFor);
  return {complete:true,profiles,indexNow:{version:1,buildId:randomUUID(),
    fingerprints:Object.fromEntries(profiles.map(p => [p,'b'.repeat(64)]))}};
};

function fixture(data = small, previous = data) {
  const api = {}, counts = {}, pages = new Map();
  for (const year of years) {
    const subset = data.filter(x => x[0] === year);
    counts[year] = subset.length;
    api[year] = {at,response:{source:'tekaski-koledar-master',generated_at:at,ok:true,sheet:year,row_count:subset.length,
      data:subset.map(([,row,datum,naziv_prireditve,kraj]) => ({
        row,datum,naziv_prireditve,kraj,status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'}))}};
  }
  for (const x of data) {
    for (const p of pathsFor(x)) {
      const language = p.startsWith('tek/') ? 'sl' : 'en';
      const code = createHash('sha256').update(JSON.stringify(x.slice(0,5))).digest('hex');
      pages.set(p,'<html lang="'+language+'"><link rel="canonical" href="https://tekaski-koledar.si/'+p+'">'+
        '<main data-race-profile data-finder-return-language="'+language+'" data-stk-edition="'+code+
        '" data-stk-indexnow-fingerprint="'+'b'.repeat(64)+'"><time class="event-detail-date-card" datetime="'+
        x[2]+'"></time><h1 id="event-detail-title">'+x[3]+'</h1></main></html>');
    }
  }
  const input = {version:1, master:{complete:true,at,revision:'r',endRevision:'r',hidden:{2026:[],2027:[]},counts,rows:structuredClone(data)},
    api,previous:{receipt:makeReceipt(previous),rows:previous},approved:[]};
  const candidate = makeReceipt(data);
  const local = p => pages.get(p.replace(/index\.html$/,''));
  const published = p => p.startsWith('.') ? JSON.stringify(candidate) : local(p);
  const run = (remote,clock = () => now) => prove(input,candidate,local,remote,clock);
  return {input,candidate,pages,local,published,run};
}

test('every edition is a regression case, also when the receipt silently drops both languages', async () => {
  const f = fixture(rows);
  assert.equal((await f.run(f.published)).profiles,832);
  assert.equal(replayPairs(rows,f.candidate),416);
  for (const x of rows) {
    const partial = makeReceipt(rows.filter(r => r !== x));
    assert.equal((await prove(f.input,partial,f.local,null,()=>now)).reason,'PATH_SET');
  }
});

test('loss of one language, unexpected path, wrong release, or changed fingerprint', async () => {
  const f = fixture();
  f.candidate.profiles.pop();
  assert.equal((await f.run()).state,'UNKNOWN');
  const g = fixture();
  Object.assign(g.candidate,makeReceipt([...small,['2027',800,'2027-01-03','New','Kraj','R001111']]));
  assert.equal((await g.run()).state,'REVIEW');
  const h = fixture();
  assert.equal((await h.run(p => p.startsWith('.') ? JSON.stringify(h.input.previous.receipt) : h.published(p))).reason,'WRONG_RELEASE');
  let n = 0;
  assert.equal((await h.run(p => p.startsWith('.') && ++n > 1 ?
    JSON.stringify(h.input.previous.receipt) : h.published(p))).reason,'WRONG_RELEASE');
  h.candidate.indexNow.fingerprints[h.candidate.profiles[0]] = 'a'.repeat(64);
  assert.equal((await h.run()).state,'REVIEW');
  h.candidate.indexNow.buildId = h.input.previous.receipt.indexNow.buildId;
  assert.equal((await h.run()).reason,'REUSED_BUILD');
});

test('full fresh responses and matching identities are mandatory',async () => {
  for (const fn of [
    e=>e.api[2026].response.generated_at='2026-01-01T10:00:00Z',
    e=>e.master.complete=false, e=>e.master.endRevision='changed', e=>e.master.at='2027-01-01T00:00:00Z',
    e=>e.api[2026].at='2026-12-30T10:00:00Z', e=>e.api[2027].response.nextPageToken='x',
    e=>e.api[2027].response.partial=true, e=>e.api[2027].response.row_count=2,
    e=>e.api[2026].response.data.pop(), e=>e.api[2026].response.sheet='2027',
    e=>{e.api[2026].response.data.pop();e.api[2026].response.row_count--;}
  ]) {
    const f = fixture();
    fn(f.input);
    assert.equal((await f.run()).state,'UNKNOWN');
  }
  for (const fn of [
    e=>e.master.rows[0][5]='', e=>e.master.rows[1][5]=e.master.rows[0][5],
    e=>e.api[2026].response.data[0].datum='2026-03-11',
    e=>e.api[2027].response.data[0].kraj='Drugo',
    e=>e.api[2026].response.data[1]=e.api[2026].response.data[0]
  ]) {
    const f = fixture();
    fn(f.input);
    assert.equal((await f.run()).state,'REVIEW');
  }
  const f = fixture();
  let time = now;
  assert.equal((await f.run(()=>{throw Error('offline');})).state,'UNKNOWN');
  assert.equal((await f.run(f.published,()=>{const v=time;time+=3600001;return v;})).state,'UNKNOWN');
});

test('new, correctly withdrawn and renamed races vs unapproved or stale deltas',async () => {
  assert.equal((await fixture(small,small.slice(1)).run()).state,'BUILD_MATCH');
  const renamed = structuredClone(small);
  renamed[0][3]='Novo ime';
  const moved = structuredClone(small);
  moved[0][1]=44;
  for (const changed of [small.slice(1),renamed,moved]) {
    const f = fixture(changed,small);
    assert.equal((await f.run()).reason,'DELTA_REVIEW');
    f.input.approved = changeSet(small,changed).map(change=>({ref:'CHANGE_LOG/1',change:structuredClone(change)}));
    assert.equal((await f.run(f.published)).state,'PUBLISHED_MATCH');
    f.input.approved[0].change[0][5]='R999999';
    assert.equal((await f.run()).state,'REVIEW');
  }
});

test('read back every profile, language, date, canonical URL, title and identity',async () => {
  const f = fixture();
  for (const [from,to] of [['datetime="2026','datetime="2025'],['Tek Št.','X'],['data-stk-edition="','data-stk-edition="0'],
    ['lang="sl"','lang="en"'],['href="https','href="http'],['<main','<aside']]) {
    const result = await f.run(p => p.startsWith('.') ? f.published(p) : f.published(p).replace(from,to));
    assert.equal(result.state,'REVIEW');
  }
  assert.equal(pathsFor(['2027',2,'','EAORCH2026 – Čez hrib!'])[0],'tek/2027/r000002-cez-hrib/');
});

test('unfiltered API includes the explicitly non-public archive, still prove every input row',async () => {
  const f = fixture();
  f.input.master.counts[2026]++;
  f.input.master.hidden[2026].push([54,'neuradno']);
  const a = f.input.api[2026].response;
  a.row_count++;
  a.data.push({row:54,status_dogodka:'neuradno',vidno_v_javnem_koledarju:'NE'});
  assert.equal((await f.run()).state,'BUILD_MATCH');
  a.data.pop();
  a.row_count--;
  assert.equal((await f.run()).state,'UNKNOWN');
});
