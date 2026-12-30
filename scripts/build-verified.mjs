import { existsSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { validateReceipt } from './indexnow.mjs';

const receipt = '.stk-build-complete.json';
const profile = /^(?:tek|en\/races)\/(20[0-9]{2})\/r\d{6}-[a-z0-9-]+\/$/;
const normalized = value => String(value).replace(/^\//, '').replace(/\/?$/, '/');

export function verifiedOutput() {
  return { name: 'stk-verified-static-output', hooks: {
    'astro:build:done': ({ dir, pages }) => {
      const profiles = pages.map(p => normalized(p.pathname)).filter(p => profile.test(p)).sort();
      const fingerprints = Object.fromEntries(profiles.map(path => {
        const html = readFileSync(new URL(`${path}index.html`, dir), 'utf8');
        const matches = [...html.matchAll(/data-stk-indexnow-fingerprint="([a-f0-9]{64})"/g)];
        if (matches.length !== 1) throw new Error(`Missing or ambiguous public edition fingerprint: ${path}`);
        return [path, matches[0][1]];
      }));
      // Only public account-enabled builds add clickjacking and external-script restrictions.
      // No default-build change; preserve unrelated assets and endpoints.
      if(process.env.PUBLIC_STK_RUNNER_ACCOUNT_ENABLED==='true'||process.env.PUBLIC_STK_RUNNER_ACCOUNT_STAGING==='true'){
        const target=new URL('_headers',dir);
        const rules=['/','/en/','/moji-teki/*','/en/my-races/*','/tek/*','/en/races/*','/iskalnik-tekov/*','/en/find-races/*','/druzinam-prijazni-teki/*','/en/family-friendly-races/*'].map(path=>path+"\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com").join('\n');
        if(existsSync(target))throw new Error('Review existing _headers before adding account protections');
        writeFileSync(target,rules+'\n');
      }
      writeFileSync(new URL(receipt, dir), JSON.stringify({ complete: true, profiles,
        indexNow: { version: 1, buildId: randomUUID(), fingerprints } }) + '\n');
    }
  } };
}

export function verifyBuild(dir) {
  const file = join(dir, receipt);
  if (!existsSync(file)) throw new Error('Build did not reach astro:build:done; refusing partial output.');
  const result = JSON.parse(readFileSync(file, 'utf8'));
  if (result.complete !== true || !Array.isArray(result.profiles) ||
      result.profiles.some(p => typeof p !== 'string' || !profile.test(p))) throw new Error('Invalid build receipt.');
  const paths = new Set(result.profiles);
  if (paths.size !== result.profiles.length) throw new Error('Duplicate profile paths.');
  for (const year of new Set(['2026', '2027', ...[...paths].map(p => /\/(20[0-9]{2})\//.exec(p)[1])])) {
    const sl = [...paths].filter(p => p.startsWith(`tek/${year}/`));
    const en = [...paths].filter(p => p.startsWith(`en/races/${year}/`));
    if (!sl.length || sl.length !== en.length || sl.some(p => !paths.has(p.replace(/^tek\//, 'en/races/'))))
      throw new Error(`Incomplete SL/EN profiles for ${year}.`);
    for (const prefix of [`tek/${year}`, `en/races/${year}`]) {
      const actual = readdirSync(join(dir, prefix), { withFileTypes: true }).filter(x => x.isDirectory());
      if (actual.length !== sl.length) throw new Error(`Profile count mismatch for ${prefix}.`);
    }
  }
  for (const p of paths) if (!existsSync(join(dir, p, 'index.html'))) throw new Error('Missing generated profile.');
  return paths.size;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = resolve('dist');
  rmSync(join(dir, receipt), { force: true });
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../node_modules/astro/astro.js', import.meta.url)), 'build'], { stdio: 'inherit' });
  if (result.status !== 0) process.exitCode = result.status || 1;
  else {
    try {
      const count = verifyBuild(dir);
      validateReceipt(JSON.parse(readFileSync(join(dir, receipt), 'utf8')));
      console.log(`[STK] Verified ${count} SL/EN race profiles; build complete.`);
      // Advisory only. Keep the existing hard build checks and IndexNow independent.
      try {
        const { shadow } = await import('./release-shadow.mjs');
        console.log('[STK] DEV-063', JSON.stringify(await shadow(dir)));
      } catch { console.warn('[STK] DEV-063 UNKNOWN'); }
    }
    catch (error) { console.error(`[STK] ${error.message}`); process.exitCode = 1; }
  }
}
