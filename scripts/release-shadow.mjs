// DEV-063. Offline by default. Never submit to IndexNow or read privileged APIs.
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ORIGIN, validateReceipt } from './indexnow.mjs';

const years = ['2026', '2027'];
const receipt = '.stk-build-complete.json';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean = s => s.replace(/[‐‑‒–—―]/g, '-').replace(/^EAORCH2026\s*-\s*/i, '').replace(/\s+/g,' ').trim();
const same = (x,y) => JSON.stringify(x) === JSON.stringify(y);
const requireProof = (ok, reason, state = 'UNKNOWN') => {
  if (!ok) throw Object.assign(new Error(reason), { evidenceState: state });
};
const review = (ok, reason) => requireProof(ok, reason, 'REVIEW');
const noProof = error => error?.evidenceState ?
  { state: error.evidenceState, reason: error.message } : { state: 'UNKNOWN', reason: 'READ_OR_SCHEMA' };

export function pathsFor([year,row,,title]) {
  const slug = clean(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('sl-SI')
    .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80) || 'tek';
  return ['tek','en/races'].map(prefix => [prefix,year,'r'+String(row).padStart(6,'0')+'-'+slug,''].join('/'));
}

function editions(rows) {
  const out = new Map(), ids = new Set();
  for (const item of rows) {
    const [year,row,date,title,place,id] = item;
    requireProof(item.length === 6 && years.includes(year) && Number.isInteger(row) && row >= 2 && row < 1000000 &&
      /^\d{4}-\d\d-\d\d$/.test(date) && date.startsWith(year+'-') &&
      new Date(date).toISOString().slice(0,10) === date &&
      [title,place].every(x => typeof x === 'string' && x && x.trim() === x) && clean(title), 'INVALID_EDITION');
    review(typeof id === 'string' && /^R\d{6}$/.test(id), 'UNRESOLVED_REGISTRY_ID');
    const key = year+'/'+row;
    const edition = id+'/'+date;
    review(!out.has(key) && !ids.has(edition), 'DUPLICATE_EDITION');
    out.set(key,item);
    ids.add(edition);
  }
  for (const y of years) requireProof(rows.some(x => x[0] === y), 'MISSING_YEAR');
  return out;
}

function checkReceipt(r, rows) {
  try { validateReceipt(r); } catch { requireProof(false, 'INVALID_RECEIPT'); }
  const expected = rows.flatMap(pathsFor).sort();
  review(same(expected,[...r.profiles].sort()), 'PATH_SET');
}

// A row move or swap requires a decision for each affected old row. A new
// row without a predecessor requires both independent sources, never a count.
export function changeSet(before, after) {
  const current = editions(after);
  const changes = [];
  for (const [k,old] of editions(before)) {
    const next = current.get(k) ?? null;
    if (!same(old,next)) changes.push([old,next]);
  }
  return changes;
}

function fresh(value, now) {
  const elapsed = now - Date.parse(value);
  requireProof(typeof value === 'string' && value.endsWith('Z') && elapsed >= 0 && elapsed <= 3600000, 'STALE_OR_FUTURE');
}

function checkSources(e, now) {
  requireProof(e.version === 1 && e.master.complete === true && e.master.revision &&
    e.master.revision === e.master.endRevision, 'INCOMPLETE_MASTER');
  fresh(e.master.at, now);
  const current = editions(e.master.rows);
  for (const y of years) {
    const packet = e.api[y], a = packet.response;
    fresh(packet.at, now);
    fresh(a.generated_at, now);
    const count = e.master.counts[y];
    requireProof(a.source === 'tekaski-koledar-master' && Array.isArray(e.master.hidden[y]), 'SOURCE');
    requireProof(a.ok === true && String(a.sheet) === y && Array.isArray(a.data) && a.row_count === a.data.length &&
      a.data.length === count && !a.nextPageToken && !a.next_page_token &&
      !a.next && !a.hasMore && !a.has_more && !a.partial && !a.truncated && !a.error &&
      (a.total == null || a.total === count), 'INCOMPLETE_API');
    const seen = new Set();
    const hidden = [];
    let visible = 0;
    for (const x of a.data) {
      const row = Number(x.row);
      const entry = current.get(y+'/'+row);
      review(Number.isInteger(row) && row >= 2 && !seen.has(row) && String(row) === String(x.row), 'API_ROW');
      seen.add(row);
      if (x.vidno_v_javnem_koledarju === 'NE') {
        hidden.push([row,x.status_dogodka]);
        continue;
      }
      visible++;
      review(entry &&
        same(entry.slice(2,5),[x.datum,x.naziv_prireditve.trim(),x.kraj.trim()]) &&
        x.status_dogodka === 'potrjeno' && x.vidno_v_javnem_koledarju === 'DA', 'API_IDENTITY');
    }
    requireProof(same(hidden,e.master.hidden[y]) &&
      visible === e.master.rows.filter(x => x[0] === y).length, 'INCOMPLETE_PROJECTION');
  }
  checkReceipt(e.previous.receipt,e.previous.rows);
  const required = changeSet(e.previous.rows,e.master.rows);
  review(Array.isArray(e.approved) && required.length === e.approved.length && required.every(change =>
    e.approved.filter(a => typeof a.ref === 'string' && a.ref.trim() && same(a.change,change)).length === 1),
  'DELTA_REVIEW');
}

const decode = s => s.replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/g, x =>
  ({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&#x27;':"'"})[x]);

function inspect(html, path, item, fingerprint) {
  const lang = path.startsWith('tek/') ? 'sl' : 'en';
  const one = re => {
    const matches = [...html.matchAll(re)];
    review(matches.length === 1,'MISSING_OR_AMBIGUOUS_MARKUP');
    return matches[0][1] ?? matches[0][0];
  };
  const main = one(/<main\b[^>]*\bdata-race-profile\b[^>]*>/g);
  const canonical = one(/<link\b[^>]*\srel="canonical"[^>]*>/g);
  review(canonical.includes(' href="'+ORIGIN+'/'+path+'"') &&
    one(/<html\b[^>]*\slang="([^"]+)"/g) === lang &&
    main.includes(' data-finder-return-language="'+lang+'"') &&
    main.includes(' data-stk-edition="'+digest(item.slice(0,5))+'"') &&
    main.includes(' data-stk-indexnow-fingerprint="'+fingerprint+'"') &&
    one(/<time\b[^>]*class="event-detail-date-card"[^>]*\sdatetime="([^"]+)"/g) === item[2] &&
    decode(one(/<h1\b[^>]*\sid="event-detail-title"[^>]*>([^<]*)<\/h1>/g)) === clean(item[3]),
  'PROFILE_CONTENT');
}

// loadPublished is explicitly opt-in. Read the receipt before AND after all profiles.
export async function prove(e, candidate, loadLocal, loadPublished, clock = Date.now) {
  try {
    checkReceipt(candidate,e.master.rows);
    checkSources(e, clock());
    review(candidate.indexNow.buildId !== e.previous.receipt.indexNow.buildId,'REUSED_BUILD');
    const checkLive = async () => {
      const actual = JSON.parse(await loadPublished(receipt));
      checkReceipt(actual,e.master.rows);
      review(same(actual,candidate),'WRONG_RELEASE');
    };
    if (loadPublished) await checkLive();
    for (const row of e.master.rows) {
      for (const p of pathsFor(row)) {
        const hash = candidate.indexNow.fingerprints[p];
        inspect(await loadLocal(p+'index.html'),p,row,hash);
        if (loadPublished) inspect(await loadPublished(p),p,row,hash);
      }
    }
    if (loadPublished) await checkLive();
    checkSources(e,clock());
    return {state:loadPublished ? 'PUBLISHED_MATCH' : 'BUILD_MATCH', profiles:candidate.profiles.length,
      buildId:candidate.indexNow.buildId};
  } catch (error) { return noProof(error); }
}

async function live(path) {
  const r = await fetch(ORIGIN+'/'+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  requireProof(r.status === 200,'HTTP_FAILURE');
  return r.text();
}

// Reusable negative controls derived from a verified build. No page requests.
export function replayPairs(rows, candidate) {
  checkReceipt(candidate,rows);
  let detected = 0;
  for (const row of rows) {
    const pair = pathsFor(row);
    const profiles = candidate.profiles.filter(p => !pair.includes(p));
    const fingerprints = {...candidate.indexNow.fingerprints};
    for (const p of pair) delete fingerprints[p];
    const broken = {...candidate,profiles,indexNow:{...candidate.indexNow,fingerprints}};
    try { checkReceipt(broken,rows); }
    catch (error) {
      if (!error.evidenceState) throw error;
      detected++;
    }
  }
  review(detected === rows.length,'MISSED_PAIR');
  return detected;
}

export async function shadow(dir, published = false) {
  try {
    const file = process.env.STK_RELEASE_EVIDENCE;
    requireProof(file && isAbsolute(file) && !realpathSync(file).startsWith(realpathSync(dir)+sep),'NO_PRIVATE_INPUT');
    const raw = readFileSync(file);
    requireProof(createHash('sha256').update(raw).digest('hex') === process.env.STK_RELEASE_SHA256,'UNPINNED');
    const read = p => readFileSync(join(dir,p),'utf8');
    const evidence = JSON.parse(raw), candidate = JSON.parse(read(receipt));
    const result = await prove(evidence,candidate,read,published ? live : null);
    if (result.state.endsWith('_MATCH')) result.replayed = replayPairs(evidence.master.rows,candidate);
    return result;
  } catch (error) { return noProof(error); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await shadow(resolve('dist'),process.argv[2] === '--published');
  console.log(JSON.stringify(result));
  if (!result.state.endsWith('_MATCH')) process.exitCode = result.state === 'REVIEW' ? 2 : 3;
}
