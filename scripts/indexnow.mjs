import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const ORIGIN = 'https://tekaski-koledar.si';
const RECEIPT = '/.stk-build-complete.json';
const API = 'https://api.indexnow.org/indexnow';
const KEY = '7d48e4abb1282106688bc26ccead322e'; // Public protocol ownership proof, not an account credential.
const PATH = /^(?:tek|en\/races)\/(20[0-9]{2})\/r\d{6}-[a-z0-9-]+\/$/;
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9-]{36}$/;
const LIMIT = 150; // Unexpected widespread changes require review, never a mass submission.

export function validateReceipt(receipt) {
  const data = receipt?.indexNow;
  if (receipt?.complete !== true || data?.version !== 1 || !ID.test(data.buildId ?? '') ||
      !Array.isArray(receipt.profiles) || !receipt.profiles.length || receipt.profiles.length > 5000 ||
      !data.fingerprints || typeof data.fingerprints !== 'object' || Array.isArray(data.fingerprints)) {
    throw new Error('Unusable production receipt');
  }
  const paths = new Set(receipt.profiles);
  if (paths.size !== receipt.profiles.length || Object.keys(data.fingerprints).length !== paths.size) throw new Error('Duplicate or mismatched profiles');
  for (const path of paths) {
    if (typeof path !== 'string' || !PATH.test(path) || !Object.hasOwn(data.fingerprints, path) || !HASH.test(data.fingerprints[path])) throw new Error('Invalid public profile fingerprint');
    const counterpart = path.startsWith('tek/') ? path.replace(/^tek\//,'en/races/') : path.replace(/^en\/races\//,'tek/');
    if (!paths.has(counterpart)) throw new Error('Missing language counterpart');
  }
  for (const year of ['2026','2027']) if (![...paths].some(p=>p.startsWith(`tek/${year}/`))) throw new Error('Missing public year');
  return receipt;
}

export function changedProfiles(previous, current) {
  validateReceipt(current);
  if (previous == null) return []; // Establish a baseline; never submit an entire historic catalog.
  validateReceipt(previous);
  const before = previous.indexNow.fingerprints;
  const changed = current.profiles.filter(path => before[path] !== current.indexNow.fingerprints[path]);
  if (changed.length > LIMIT) throw new Error(`Unexpected ${changed.length} changed URLs; review before notifying`);
  return changed.sort(); // Only present URLs: no removals, API paths, query strings, assets or admin.
}

async function get(path, fetcher = fetch) {
  const response = await fetcher(`${ORIGIN}${path}`, { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'cache-control': 'no-cache' } });
  if (!response.ok) throw new Error(`Production check ${path}: HTTP ${response.status}`);
  return response;
}
export async function publishedReceipt(fetcher = fetch) {
  return validateReceipt(await (await get(RECEIPT, fetcher)).json());
}
export async function waitForPublished(beforeId, { fetcher = fetch, attempts = 60, delay = 10000, sleeper = sleep } = {}) {
  if (!ID.test(beforeId ?? '')) throw new Error('Missing verified pre-build receipt; no notification');
  for (let i=0;i<attempts;i++) {
    try { const receipt=await publishedReceipt(fetcher); if(receipt.indexNow.buildId !== beforeId) return receipt; } catch { /* deployment not yet visible */ }
    if (i+1<attempts) await sleeper(delay);
  }
  throw new Error('New verified production build not observed; no notification');
}

export async function notify(previous, current, fetcher = fetch) {
  const changed = changedProfiles(previous, current);
  if (!changed.length) return { count: 0, status: 'no-op' };
  const proof = await (await get(`/${KEY}.txt`, fetcher)).text();
  if (proof.trim() !== KEY) throw new Error('IndexNow ownership proof mismatch');
  // Verify the exact live content for only the new/changed profiles, not the whole catalog.
  for (let i=0;i<changed.length;i+=6) await Promise.all(changed.slice(i,i+6).map(async path=>{
    const response=await get(`/${path}`,fetcher), html=await response.text();
    if (!response.headers.get('content-type')?.includes('text/html') ||
        /\b(noindex|none)\b/i.test(response.headers.get('x-robots-tag')??'') ||
        [...html.matchAll(/<meta\s+[^>]*>/gi)].some(([tag]) => /\bname=["'](?:robots|bingbot)["']/i.test(tag) && /\bcontent=["'][^"']*\b(?:noindex|none)\b/i.test(tag)) ||
        !html.includes(`data-stk-indexnow-fingerprint="${current.indexNow.fingerprints[path]}"`) ||
        !html.includes(`rel="canonical" href="${ORIGIN}/${path}"`) &&
        !html.includes(`href="${ORIGIN}/${path}" rel="canonical"`)) {
      throw new Error(`Public profile verification failed: ${path}`);
    }
  }));
  const latest = await publishedReceipt(fetcher);
  if (latest.indexNow.buildId !== current.indexNow.buildId) throw new Error('Production changed during verification; no submission');
  const response = await fetcher(API, { method:'POST', redirect:'error', signal:AbortSignal.timeout(20000),
    headers:{'content-type':'application/json; charset=utf-8'}, body:JSON.stringify({host:new URL(ORIGIN).hostname,key:KEY,keyLocation:`${ORIGIN}/${KEY}.txt`,urlList:changed.map(path=>`${ORIGIN}/${path}`)}) });
  if (![200,202].includes(response.status)) throw new Error(`IndexNow HTTP ${response.status}; previous baseline retained`);
  return {count:changed.length,status:response.status};
}

async function run() {
  const state = process.argv[2];
  const beforeId = process.env.STK_PREVIOUS_BUILD_ID;
  if (!state) throw new Error('State file argument missing');
  const current = await waitForPublished(beforeId);
  const previous = existsSync(state) ? validateReceipt(JSON.parse(readFileSync(state,'utf8'))) : null;
  const result = await notify(previous,current);
  writeFileSync(state,JSON.stringify(current)+'\n');
  console.log(`[STK IndexNow] ${previous ? 'changed profiles' : 'initial baseline only'}: ${result.count}; response: ${result.status}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await run();
