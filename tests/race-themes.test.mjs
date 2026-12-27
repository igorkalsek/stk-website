import {test} from 'node:test';
import assert from 'node:assert/strict';
import { RACE_THEMES, themePath, themeSitemapPaths, matchesRaceTheme, selectRaceTheme } from '../.cache/dist-test/utils-race-themes.js';
import { buildSitemapPaths } from '../.cache/dist-test/utils-sitemap.js';
const theme=key=>RACE_THEMES.find(t=>t.key===key);
const r=(surface,distances,date='2027-01-09',year='2027',title='Race')=>({surface,distances,date,year,title});
test('six pairs of canonical, unique sitemap entry points',()=>{assert.equal(RACE_THEMES.length,6);assert.equal(new Set(themeSitemapPaths()).size,12);for(const t of RACE_THEMES){assert.ok(buildSitemapPaths([]).includes(themePath(t,'sl')));assert.ok(buildSitemapPaths([]).includes(themePath(t,'en')));}});
test('mixed surfaces supported, unknown surfaces not invented',()=>{assert.ok(matchesRaceTheme(r('cesta/trail','10'),theme('road')));assert.ok(matchesRaceTheme(r('cesta/trail','10'),theme('trail')));assert.ok(matchesRaceTheme(r('gorski/trail','5'),theme('mountain')));assert.equal(matchesRaceTheme(r('','10'),theme('road')),false);assert.equal(matchesRaceTheme(r('','10'),theme('calendar')),true);});
test('10 km requires actual 10 km discipline, half is road 21–21.1 km',()=>{assert.equal(matchesRaceTheme(r('cesta','5;9.5;10.4'),theme('10k')),false);assert.ok(matchesRaceTheme(r('trail','5;10;50'),theme('10k')));assert.ok(matchesRaceTheme(r('cesta','21.098;42.195'),theme('half')));assert.ok(matchesRaceTheme(r('cesta','21,1'),theme('half')));assert.equal(matchesRaceTheme(r('trail','21.1'),theme('half')),false);assert.equal(matchesRaceTheme(r('cesta','20;22'),theme('half')),false);});
test('theme snapshots omit past and wrong years, sort without altering inputs',()=>{const rows=[r('cesta','10','2027-02-01'),r('cesta','10','2027-01-01'),r('cesta','10','2027-01-12'),r('cesta','10','2026-12-30','2026')];assert.deepEqual(selectRaceTheme(rows,theme('10k'),'2027-01-09').map(x=>x.date),['2027-01-12','2027-02-01']);assert.equal(rows.length,4);});
test('theme distance emphasis uses only exact matching disciplines', async()=>{
  const {themeMatchingDistances}=await import('../.cache/dist-test/utils-race-themes.js');
  assert.deepEqual(themeMatchingDistances('5;9.5;10;10.4;10',theme('10k')),[10]);
  assert.deepEqual(themeMatchingDistances('20;21.098;21,1;22',theme('half')),[21.098,21.1]);
  assert.deepEqual(themeMatchingDistances('5;10',theme('road')),[]);
});
